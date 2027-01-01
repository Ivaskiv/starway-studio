import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any, notify: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/db/client.js', () => ({ prisma: state.db }))
vi.mock('@/modules/wheel/telegram.js', () => ({ sendWheelNotification: state.notify }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onWheelCompleted: vi.fn() } }))
vi.mock('@/modules/gamification/service.js', () => ({ getProfile: vi.fn(async () => ({})), getStreakSummary: vi.fn(async () => ({})), getLevelState: vi.fn(async () => ({ multiplier: 1, levelTitle: 'test' })) }))
vi.mock('@/modules/streak/service.js', () => ({ registerStreakActivity: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: () => false, updateUserState: vi.fn() }))

describe.skipIf(process.env.RUN_WHEEL_INTEGRATION !== '1')('completed wheels on isolated PostgreSQL', () => {
  const expertId = randomUUID(), userId = randomUUID(), otherId = randomUUID(), configId = randomUUID(), suffix = randomUUID()
  let execute: typeof import('@/modules/wheel/service.js').executeWheelWorkflow
  let spheres: typeof import('@/modules/wheel/types.js').WHEEL_SPHERES
  const assertTarget = async () => {
    const u = new URL(process.env.DATABASE_URL ?? '')
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe database target')
    const rows = await state.db.$queryRaw`SELECT current_database()::text AS db`
    if (rows[0].db !== 'starway_payment_test') throw Error('Unsafe database target')
  }
  beforeAll(async () => {
    const u = new URL(process.env.DATABASE_URL ?? '')
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe database target')
    state.db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
    await assertTarget()
    await state.db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Test' } })
    await state.db.user.createMany({ data: [{ id: userId, email: `${suffix}-a@example.invalid` }, { id: otherId, email: `${suffix}-b@example.invalid` }] })
    await state.db.balanceWheelConfig.create({ data: { id: configId, expertId, name: 'test' } })
    execute = (await import('@/modules/wheel/service.js')).executeWheelWorkflow
    spheres = (await import('@/modules/wheel/types.js')).WHEEL_SPHERES
  }, 30000)
  afterAll(async () => {
    if (!state.db) return
    await assertTarget()
    await state.db.event.deleteMany({ where: { userId: { in: [userId, otherId] } } })
    await state.db.userBalanceEntry.deleteMany({ where: { userId: { in: [userId, otherId] } } })
    await state.db.microTask.deleteMany({ where: { userId: { in: [userId, otherId] } } })
    await state.db.balanceWheelConfig.deleteMany({ where: { id: configId, expertId } })
    await state.db.user.deleteMany({ where: { id: { in: [userId, otherId] } } })
    await state.db.expert.deleteMany({ where: { id: expertId } })
    await state.db.$disconnect()
  }, 30000)
  const wheel = (first: number) => spheres.map((categoryId, i) => ({ categoryId, score: i === 0 ? first : i + 1 }))
  const base = () => ({ userId, expertId, balanceConfigId: configId, userContext: { name: 'Test', email: null, phone: null, age: null } })
  const rows = (owner: string) => state.db.userBalanceEntry.findMany({ where: { userId: owner }, orderBy: { createdAt: 'asc' } })

  it('saves one free wheel for concurrent copies of one request and refuses a second free pass', async () => {
    await assertTarget()
    const input = { ...base(), scores: wheel(1), firstFreeOnly: true, submissionId: randomUUID() }
    await expect(execute({ ...input, scores: wheel(11) })).rejects.toThrow('wheel_invalid_score')
    await expect(execute({ ...input, balanceConfigId: randomUUID() })).rejects.toThrow()
    expect(await rows(userId)).toHaveLength(0)

    const results = await Promise.all([execute(input), execute(input), execute(input)])
    expect(results.map(r => r.duplicate).sort()).toEqual([false, true, true])
    expect(new Set(results.map(r => r.entry.id))).toEqual(new Set([input.submissionId]))
    expect(await rows(userId)).toHaveLength(1)
    expect(state.notify).toHaveBeenCalledTimes(1)
    expect(await state.db.microTask.count({ where: { userId } })).toBe(2)
    await expect(execute({ ...input, scores: wheel(9), submissionId: randomUUID() })).rejects.toThrow('wheel_first_free_consumed')
    await expect(execute({ ...input, userId: otherId })).rejects.toThrow('wheel_submission_conflict')
  }, 30000)

  it('keeps every completed pass within the same month and compares it with the one before', async () => {
    await assertTarget()
    const [first] = await rows(userId)
    const second = await execute({ ...base(), scores: wheel(4), submissionId: randomUUID() })
    const third = await execute({ ...base(), scores: wheel(7), submissionId: randomUUID() })
    const saved = await rows(userId)
    expect(saved.map((row: any) => row.scores.finance)).toEqual([1, 4, 7])
    expect(saved[0]).toEqual(first)
    expect(second.insights.comparison?.rows[0]).toEqual({ categoryId: 'finance', before: 1, after: 4, change: 3 })
    expect(third.insights.comparison?.previousId).toBe(second.entry.id)

    // A late repeat of an old request returns that old pass and adds nothing.
    const repeat = await execute({ ...base(), scores: wheel(4), submissionId: second.entry.id })
    expect(repeat).toMatchObject({ duplicate: true, entry: { id: second.entry.id } })
    expect(await rows(userId)).toHaveLength(3)
  }, 30000)

  it('does not double a pass sent twice by an app version without a submission id', async () => {
    await assertTarget()
    await execute({ ...base(), userId: otherId, scores: wheel(5) })
    expect((await execute({ ...base(), userId: otherId, scores: wheel(5) })).duplicate).toBe(true)
    expect(await rows(otherId)).toHaveLength(1)
  }, 30000)

  it('stores the chosen focus for the own wheel only and leaves the scores untouched', async () => {
    await assertTarget()
    const { getWheelFocus, saveWheelFocus } = await import('@/modules/wheel/focus.js')
    const [row] = await rows(userId)
    expect(await getWheelFocus(row.id)).toBeNull()
    expect(await saveWheelFocus(otherId, row.id, 'mind')).toBe(false)
    expect(await saveWheelFocus(userId, row.id, 'mind')).toBe(true)
    expect(await saveWheelFocus(userId, row.id, 'health')).toBe(true)
    expect(await getWheelFocus(row.id)).toBe('health')
    expect((await rows(userId))[0]).toEqual(row)
  }, 30000)

  it('counts the week from the real records in the zone of the person', async () => {
    await assertTarget()
    const { collectWeeklyData } = await import('@/modules/ai-mentor/weekly-analysis/data.js')
    await state.db.userBalanceEntry.deleteMany({ where: { userId } })
    const scores = (first: number) => ({ ...Object.fromEntries(wheel(first).map(s => [s.categoryId, s.score])), __regenCount: 2 })
    const add = (createdAt: string, first: number) => state.db.userBalanceEntry.create({ data: { userId, expertId, balanceConfigId: configId, scores: scores(first), createdAt: new Date(createdAt) } })
    await add('2026-12-27T21:30:00Z', 2) // Sunday 23:30 in Kyiv: the week before
    await add('2026-12-27T22:30:00Z', 3) // Monday 00:30 in Kyiv: this week
    await add('2026-12-30T10:00:00Z', 6)
    await add('2026-12-30T10:02:00Z', 6) // twin left by a repeated request
    const end = new Date('2027-01-03T17:00:00Z') // Sunday 19:00 in Kyiv
    const start = new Date(end.getTime() - 7 * 86_400_000)
    const kyiv = await collectWeeklyData(userId, start, end)
    expect(kyiv.wheelCheckins).toBe(2)
    expect(kyiv.wheelScores).toHaveLength(8)
    expect(kyiv.wheelScores[0]).toEqual({ sphere: 'Гроші', score: 6, prev: 3 })
    await state.db.notificationPreference.create({ data: { userId, timezone: 'America/New_York' } })
    expect((await collectWeeklyData(userId, start, end)).wheelCheckins).toBe(1)
  }, 30000)
})
