import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    user: {
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    abTestAttempt: {
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  }

  return {
    tx,
    transaction: vi.fn(),
    score: vi.fn(),
    onTestCompleted: vi.fn(),
  }
})

vi.mock('@/db/client.ts', () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}))

vi.mock('@/core/orchestrator/testOrchestrator.ts', () => ({
  testOrchestrator: {
    onTestCompleted: mocks.onTestCompleted,
  },
}))

vi.mock('@/core/state-machine/testFoundation.ts', () => ({
  resolveCanonicalTestResult: mocks.score,
}))

import {
  startAbTestAttempt,
  saveAbTestAttemptAnswer,
  completeAbTestAttempt,
} from '@/modules/ab-test/attempts.service'

import {
  AB_TEST_QUESTION_ORDER,
  getAbTestQuestion,
} from '@/products/ab-system/content/abTest.questions'

const questions = AB_TEST_QUESTION_ORDER.map(id => {
  const q = getAbTestQuestion(id)
  return {
    id,
    prompt: q.prompt,
    answers: q.answers.map(a => ({
      id: a.id,
      text: a.text,
    })),
  }
})

const answers = questions.map(q => ({
  questionId: q.id,
  answerId: q.answers[0].id,
  question: q.prompt,
  answer: q.answers[0].text,
  answeredAt: '2026-12-17T10:00:00.000Z',
}))

const draft = {
  id: 'attempt-1',
  userId: 'owner-1',
  status: 'DRAFT',
  revision: 3,
  questions,
  answers: [],
  result: null,
  completedAt: null,
}

const input = {
  userId: 'owner-1',
  attemptId: 'attempt-1',
  revision: 3,
}

describe('Independent 8Q attempts', () => {
  beforeEach(() => {
    vi.resetAllMocks()

    mocks.transaction.mockImplementation(
      callback => callback(mocks.tx),
    )

    mocks.tx.$queryRaw.mockResolvedValue([
      { id: 'attempt-1' },
    ])

    mocks.tx.abTestAttempt.findUniqueOrThrow
      .mockResolvedValue(draft)

    mocks.tx.abTestAttempt.update
      .mockImplementation(async ({ data }) => ({
        ...draft,
        ...data,
        revision: 4,
      }))

    mocks.tx.user.findUniqueOrThrow
      .mockResolvedValue({ firstName: 'Test' })

    mocks.score.mockReturnValue({
      type: 'STATE',
      dominantScore: 8,
      categoryBreakdown: {
        STATE: 8,
        GOAL: 0,
        CHOICE: 0,
        DECISION: 0,
        ACTION: 0,
      },
    })
  })

  it('creates a separate empty attempt', async () => {
    mocks.tx.abTestAttempt.findFirst.mockResolvedValue(null)
    mocks.tx.abTestAttempt.create.mockResolvedValue(draft)

    await startAbTestAttempt('owner-1')

    expect(mocks.tx.abTestAttempt.create)
      .toHaveBeenCalledWith({
        data: {
          userId: 'owner-1',
          questions,
          answers: [],
        },
      })
  })

  it('resumes an existing draft', async () => {
    mocks.tx.abTestAttempt.findFirst.mockResolvedValue(draft)

    expect(await startAbTestAttempt('owner-1')).toEqual(draft)

    expect(mocks.tx.abTestAttempt.create)
      .not.toHaveBeenCalled()
  })

  it('rejects attempts outside the authenticated owner', async () => {
    mocks.tx.$queryRaw.mockResolvedValue([])

    await expect(completeAbTestAttempt(input))
      .rejects.toMatchObject({ code: 'NOT_FOUND' })

    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('rejects stale autosave revisions', async () => {
    await expect(saveAbTestAttemptAnswer({
      ...input,
      revision: 2,
      questionId: questions[0].id,
      answerId: questions[0].answers[0].id,
    })).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })

    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('saves the actual answer snapshot', async () => {
    const q = questions[0]
    const a = q.answers[0]

    await saveAbTestAttemptAnswer({
      ...input,
      questionId: q.id,
      answerId: a.id,
    })

    expect(mocks.tx.abTestAttempt.update)
      .toHaveBeenCalledWith({
        where: { id: draft.id },
        data: {
          answers: [expect.objectContaining({
            questionId: q.id,
            answerId: a.id,
            question: q.prompt,
            answer: a.text,
            answeredAt: expect.any(String),
          })],
          revision: { increment: 1 },
        },
      })
  })

  it('rejects invalid answer IDs', async () => {
    await expect(saveAbTestAttemptAnswer({
      ...input,
      questionId: questions[0].id,
      answerId: 'invalid',
    })).rejects.toMatchObject({
      code: 'INVALID_ANSWER',
    })

    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('rejects incomplete completion', async () => {
    await expect(completeAbTestAttempt(input))
      .rejects.toMatchObject({
        code: 'INCOMPLETE_ANSWERS',
      })

    expect(mocks.score).not.toHaveBeenCalled()
    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('rejects completion with a stale revision', async () => {
    await expect(completeAbTestAttempt({
      ...input,
      revision: 2,
    })).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })

    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('completes without restarting the acquisition funnel', async () => {
    mocks.tx.abTestAttempt.findUniqueOrThrow
      .mockResolvedValue({ ...draft, answers })

    await completeAbTestAttempt(input)

    expect(mocks.score).toHaveBeenCalledWith(answers)

    expect(mocks.tx.abTestAttempt.update)
      .toHaveBeenCalledWith({
        where: { id: draft.id },
        data: expect.objectContaining({
          status: 'COMPLETED',
          completedAt: expect.any(Date),
          revision: { increment: 1 },
          result: expect.objectContaining({
            type: 'STATE',
            description: expect.any(String),
          }),
        }),
      })

    expect(mocks.onTestCompleted).not.toHaveBeenCalled()
    expect(mocks.tx.user.update).not.toHaveBeenCalled()
  })

  it('returns an already completed attempt without rewriting it', async () => {
    const completed = {
      ...draft,
      status: 'COMPLETED',
      revision: 4,
      answers,
      result: { type: 'STATE' },
    }

    mocks.tx.abTestAttempt.findUniqueOrThrow
      .mockResolvedValue(completed)

    expect(await completeAbTestAttempt(input))
      .toEqual(completed)

    expect(mocks.score).not.toHaveBeenCalled()
    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })

  it('rejects autosave after completion', async () => {
    mocks.tx.abTestAttempt.findUniqueOrThrow
      .mockResolvedValue({
        ...draft,
        status: 'COMPLETED',
      })

    await expect(saveAbTestAttemptAnswer({
      ...input,
      questionId: questions[0].id,
      answerId: questions[0].answers[0].id,
    })).rejects.toMatchObject({
      code: 'ATTEMPT_COMPLETED',
    })

    expect(mocks.tx.abTestAttempt.update)
      .not.toHaveBeenCalled()
  })
})
