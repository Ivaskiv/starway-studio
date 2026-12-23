import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '@/db/client.js'
import {
  startAbTestAttempt,
  cancelAbTestAttempt,
  saveAbTestAttemptAnswer,
  completeAbTestAttempt,
} from '@/modules/ab-test/attempts.service.js'
import {
  AB_TEST_QUESTION_ORDER,
  getAbTestQuestion,
} from '@/products/ab-system/content/abTest.questions.js'

const enabled = process.env.RUN_ABTEST_ATTEMPT_INTEGRATION === '1'

describe.skipIf(!enabled)('8Q attempts on PostgreSQL', () => {
  const owner = randomUUID()
  const other = randomUUID()
  let safe = false

  const userSelect = {
    settings: true,
    testResultType: true,
    testCompletedAt: true,
    lifecycleState: true,
    funnelStage: true,
    focusPaid: true,
    trialEndsAt: true,
  } as const

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')

    if (
      process.env.NODE_ENV !== 'test' ||
      process.env.STARWAY_ISOLATED_DB_TEST !== '1' ||
      url.hostname !== '127.0.0.1' ||
      url.port !== '55432' ||
      url.pathname !== '/starway_payment_test' ||
      process.env.DIRECT_URL !== process.env.DATABASE_URL
    ) throw new Error('Unsafe database target')

    const db = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `

    if (db[0]?.name !== 'starway_payment_test') {
      throw new Error('Unsafe connected database')
    }

    safe = true

    await prisma.user.create({
      data: {
        id: owner,
        email: `${owner}@example.invalid`,
        testResultType: 'STATE',
        testCompletedAt: new Date('2026-01-01T10:00:00Z'),
        lifecycleState: 'TEST_DONE',
        focusPaid: true,
        settings: { ui: { abTest: { result_key: 'state' } } },
      },
      select: { id: true },
    })

    await prisma.user.create({
      data: {
        id: other,
        email: `${other}@example.invalid`,
      },
      select: { id: true },
    })
  })

  afterAll(async () => {
    if (safe) {
      await prisma.user.deleteMany({
        where: { id: { in: [owner, other] } },
      })
    }

    await prisma.$disconnect()
  })

  it('creates exactly one concurrent draft', async () => {
    const attempts = await Promise.all(
      Array.from({ length: 5 }, () => startAbTestAttempt(owner)),
    )

    expect(new Set(attempts.map(a => a.id)).size).toBe(1)

    expect(await prisma.abTestAttempt.count({
      where: { userId: owner, status: 'DRAFT' },
    })).toBe(1)
  }, 30000)

  it('rejects concurrent stale revisions and preserves the first write', async () => {
    const attempt = await startAbTestAttempt(owner)
    const q = getAbTestQuestion(AB_TEST_QUESTION_ORDER[0])

    const results = await Promise.allSettled(
      q.answers.slice(0, 2).map(answer =>
        saveAbTestAttemptAnswer({
          userId: owner,
          attemptId: attempt.id,
          revision: attempt.revision,
          questionId: q.question_id,
          answerId: answer.id,
        }),
      ),
    )

    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)

    const rejected = results.find(r => r.status === 'rejected')

    expect(rejected).toMatchObject({
      reason: { code: 'REVISION_CONFLICT' },
    })
  })

  it('rejects another user accessing the attempt', async () => {
    const attempt = await startAbTestAttempt(owner)

    await expect(completeAbTestAttempt({
      userId: other,
      attemptId: attempt.id,
      revision: attempt.revision,
    })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('preserves original funnel data and completed history', async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: owner },
      select: userSelect,
    })

    let attempt = await startAbTestAttempt(owner)

    for (const id of AB_TEST_QUESTION_ORDER) {
      const q = getAbTestQuestion(id)

      attempt = await saveAbTestAttemptAnswer({
        userId: owner,
        attemptId: attempt.id,
        revision: attempt.revision,
        questionId: id,
        answerId: q.answers[0].id,
      })
    }

    const input = {
      userId: owner,
      attemptId: attempt.id,
      revision: attempt.revision,
    }

    const [first, second] = await Promise.all([
      completeAbTestAttempt(input),
      completeAbTestAttempt(input),
    ])

    expect(first).toEqual(second)
    expect(first.status).toBe('COMPLETED')
    expect(first.result).not.toBeNull()

    await expect(saveAbTestAttemptAnswer({
      ...input,
      questionId: AB_TEST_QUESTION_ORDER[0],
      answerId: 'state',
    })).rejects.toMatchObject({
      code: 'ATTEMPT_COMPLETED',
    })

    const next = await startAbTestAttempt(owner)

    expect(next.id).not.toBe(first.id)
    expect(next.answers).toEqual([])

    expect(await prisma.abTestAttempt.findUnique({
      where: { id: first.id },
    })).toEqual(first)

    expect(await prisma.user.findUniqueOrThrow({
      where: { id: owner },
      select: userSelect,
    })).toEqual(before)
  }, 30000)

  it('cancels without deleting saved answers or completed results', async () => {
    const attempt = await startAbTestAttempt(owner)
    const id = AB_TEST_QUESTION_ORDER[0]
    const q = getAbTestQuestion(id)

    const saved = await saveAbTestAttemptAnswer({
      userId: owner,
      attemptId: attempt.id,
      revision: attempt.revision,
      questionId: id,
      answerId: q.answers[0].id,
    })

    const input = {
      userId: owner,
      attemptId: saved.id,
      revision: saved.revision,
    }

    const historyBefore = await prisma.abTestAttempt.findMany({
      where: { userId: owner, status: 'COMPLETED' },
      orderBy: { id: 'asc' },
    })

    await expect(cancelAbTestAttempt({
      ...input,
      userId: other,
    })).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await expect(cancelAbTestAttempt({
      ...input,
      revision: saved.revision - 1,
    })).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })

    const cancelled = await cancelAbTestAttempt(input)

    expect(cancelled.status).toBe('CANCELLED')
    expect(cancelled.answers).toEqual(saved.answers)
    expect(await cancelAbTestAttempt(input)).toEqual(cancelled)

    await expect(saveAbTestAttemptAnswer({
      ...input,
      questionId: id,
      answerId: q.answers[0].id,
    })).rejects.toMatchObject({ code: 'ATTEMPT_CANCELLED' })

    await expect(completeAbTestAttempt(input))
      .rejects.toMatchObject({ code: 'ATTEMPT_CANCELLED' })

    const next = await startAbTestAttempt(owner)

    expect(next.id).not.toBe(saved.id)
    expect(next.answers).toEqual([])

    expect(await prisma.abTestAttempt.findMany({
      where: { userId: owner, status: 'COMPLETED' },
      orderBy: { id: 'asc' },
    })).toEqual(historyBefore)
  })

  it('enables RLS on attempt history', async () => {
    const rows = await prisma.$queryRaw<Array<{ enabled: boolean }>>`
      SELECT relrowsecurity AS enabled
      FROM pg_class
      WHERE oid = 'public."AbTestAttempt"'::regclass
    `

    expect(rows[0]?.enabled).toBe(true)
  })

  it.each(['anon', 'authenticated'])(
    'denies direct access for %s',
    async role => {
      await expect(prisma.$transaction(async tx => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`)
        await tx.$queryRaw`SELECT id FROM "AbTestAttempt" LIMIT 1`
      })).rejects.toThrow()
    },
  )
})
