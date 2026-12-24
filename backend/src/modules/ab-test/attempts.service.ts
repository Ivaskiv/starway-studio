import type { Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { resolveCanonicalTestResult } from '../../core/state-machine/testFoundation.js'
import {
  AB_TEST_QUESTION_ORDER,
  getAbTestQuestion,
  type AbTestQuestionId,
  type AbTestAnswerKey,
} from '../../products/ab-system/content/abTest.questions.js'
import {
  getAbTestResultDefinition,
  interpolateFirstName,
} from '../../products/ab-system/content/abTest.results.js'

type AttemptQuestion = {
  id: AbTestQuestionId
  prompt: string
  answers: Array<{
    id: AbTestAnswerKey
    text: string
  }>
}

type AttemptAnswer = {
  questionId: AbTestQuestionId
  answerId: AbTestAnswerKey
  question: string
  answer: string
  answeredAt: string
}

export class AbTestAttemptError extends Error {
  constructor(
    public readonly code:
      | 'NOT_FOUND'
      | 'REVISION_CONFLICT'
      | 'INVALID_ANSWER'
      | 'INCOMPLETE_ANSWERS'
      | 'ATTEMPT_COMPLETED'
      | 'ATTEMPT_CANCELLED',
  ) {
    super(code)
    this.name = 'AbTestAttemptError'
  }
}

function snapshotQuestions(): AttemptQuestion[] {
  return AB_TEST_QUESTION_ORDER.map(id => {
    const question = getAbTestQuestion(id)
    return {
      id,
      prompt: question.prompt,
      answers: question.answers.map(answer => ({
        id: answer.id,
        text: answer.text,
      })),
    }
  })
}

export async function startAbTestAttempt(userId: string) {
  return prisma.$transaction(async tx => {
    const users = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "User"
      WHERE "id" = ${userId}
        AND "deletedAt" IS NULL
      FOR UPDATE
    `

    if (!users.length) {
      throw new AbTestAttemptError('NOT_FOUND')
    }

    const existing = await tx.abTestAttempt.findFirst({
      where: { userId, status: 'DRAFT' },
    })

    if (existing) return existing

    return tx.abTestAttempt.create({
      data: {
        userId,
        questions: snapshotQuestions(),
        answers: [],
      },
    })
  })
}

async function lockAttempt(
  tx: Prisma.TransactionClient,
  userId: string,
  attemptId: string,
) {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "AbTestAttempt"
    WHERE "id" = ${attemptId}
      AND "userId" = ${userId}
    FOR UPDATE
  `

  if (!locked.length) {
    throw new AbTestAttemptError('NOT_FOUND')
  }

  return tx.abTestAttempt.findUniqueOrThrow({
    where: { id: attemptId },
  })
}

export async function saveAbTestAttemptAnswer(input: {
  userId: string
  attemptId: string
  revision: number
  questionId: string
  answerId: string
}) {
  return prisma.$transaction(async tx => {
    const attempt = await lockAttempt(
      tx, input.userId, input.attemptId,
    )

    if (attempt.status === 'CANCELLED') {
      throw new AbTestAttemptError('ATTEMPT_CANCELLED')
    }

    if (attempt.status !== 'DRAFT') {
      throw new AbTestAttemptError('ATTEMPT_COMPLETED')
    }

    if (attempt.revision !== input.revision) {
      throw new AbTestAttemptError('REVISION_CONFLICT')
    }

    const questions =
      attempt.questions as unknown as AttemptQuestion[]

    const question = questions.find(
      item => item.id === input.questionId,
    )

    const option = question?.answers.find(
      item => item.id === input.answerId,
    )

    if (!question || !option) {
      throw new AbTestAttemptError('INVALID_ANSWER')
    }

    const answers =
      attempt.answers as unknown as AttemptAnswer[]

    const existing = answers.find(
      item => item.questionId === question.id,
    )

    if (existing?.answerId === option.id) return attempt

    const nextAnswers: AttemptAnswer[] = [
      ...answers.filter(
        item => item.questionId !== question.id,
      ),
      {
        questionId: question.id,
        answerId: option.id,
        question: question.prompt,
        answer: option.text,
        answeredAt: new Date().toISOString(),
      },
    ]

    return tx.abTestAttempt.update({
      where: { id: attempt.id },
      data: {
        answers: nextAnswers,
        revision: { increment: 1 },
      },
    })
  })
}

export async function completeAbTestAttempt(input: {
  userId: string
  attemptId: string
  revision: number
}) {
  return prisma.$transaction(async tx => {
    const attempt = await lockAttempt(
      tx, input.userId, input.attemptId,
    )

    if (attempt.status === 'COMPLETED') return attempt

    if (attempt.status === 'CANCELLED') {
      throw new AbTestAttemptError('ATTEMPT_CANCELLED')
    }

    if (attempt.revision !== input.revision) {
      throw new AbTestAttemptError('REVISION_CONFLICT')
    }

    const questions =
      attempt.questions as unknown as AttemptQuestion[]

    const answers =
      attempt.answers as unknown as AttemptAnswer[]

    const uniqueIds = new Set(
      answers.map(item => item.questionId),
    )

    if (
      questions.length !== AB_TEST_QUESTION_ORDER.length ||
      answers.length !== questions.length ||
      uniqueIds.size !== questions.length ||
      !questions.every(question =>
        answers.some(answer =>
          answer.questionId === question.id &&
          question.answers.some(
            option => option.id === answer.answerId,
          ),
        ),
      )
    ) {
      throw new AbTestAttemptError('INCOMPLETE_ANSWERS')
    }

    const result = resolveCanonicalTestResult(answers)

    const user = await tx.user.findUniqueOrThrow({
      where: { id: input.userId },
      select: { firstName: true },
    })

    const definition = getAbTestResultDefinition(
      result.type.toLowerCase() as AbTestAnswerKey,
    )

    // Retests must never transition the acquisition funnel.
    return tx.abTestAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        revision: { increment: 1 },
        result: {
          ...result,
          title: definition.title,
          description: interpolateFirstName(
            definition.msg1,
            user.firstName,
          ).replace(/\\*\\*/g, ''),
        },
      },
    })
  })
}


export async function cancelAbTestAttempt(input: {
  userId: string
  attemptId: string
  revision: number
}) {
  return prisma.$transaction(async tx => {
    const attempt = await lockAttempt(
      tx, input.userId, input.attemptId,
    )

    if (attempt.status === 'CANCELLED') return attempt

    if (attempt.status !== 'DRAFT') {
      throw new AbTestAttemptError('ATTEMPT_COMPLETED')
    }

    if (attempt.revision !== input.revision) {
      throw new AbTestAttemptError('REVISION_CONFLICT')
    }

    return tx.abTestAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'CANCELLED',
        revision: { increment: 1 },
      },
    })
  })
}
