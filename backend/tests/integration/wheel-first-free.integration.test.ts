import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any, notify: vi.fn(async () => ({ ok: true })), generate: vi.fn(async () => ({ analysis: 'test', diagnosis: 'test', personalityProfile: {}, trajectoryPrediction: {}, actionPlan: [], adaptiveMissions: [] })) }))
vi.mock('@/db/client.js', () => ({ prisma: state.db }))
vi.mock('@/modules/wheel/ai.js', () => ({ generateWheelInsights: state.generate }))
vi.mock('@/modules/wheel/pdf.js', () => ({ createWheelPDF: vi.fn(async () => Buffer.from('test')) }))
vi.mock('@/modules/wheel/telegram.js', () => ({ sendWheelNotification: state.notify }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onWheelCompleted: vi.fn() } }))
vi.mock('@/modules/gamification/service.js', () => ({ getProfile: vi.fn(), getStreakSummary: vi.fn(), getLevelState: vi.fn(async () => ({ multiplier: 1, levelTitle: 'test' })) }))
vi.mock('@/modules/streak/service.js', () => ({ registerStreakActivity: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: () => false, updateUserState: vi.fn() }))

describe.skipIf(process.env.RUN_WHEEL_INTEGRATION !== '1')('first free wheel on isolated PostgreSQL', () => {
  const expertId = randomUUID(), userId = randomUUID(), otherId = randomUUID(), configId = randomUUID(), suffix = randomUUID()
  let execute: typeof import('@/modules/wheel/service.js').executeWheelWorkflow
  let spheres: typeof import('@/modules/wheel/types.js').WHEEL_SPHERES
  const assertTarget = async () => {
    const u = new URL(process.env.DATABASE_URL ?? '')
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe database target')
    const rows = await state.db.$queryRaw`SELECT current_database() AS db`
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
    await state.db.userBalanceEntry.deleteMany({ where: { userId: { in: [userId, otherId] } } })
    await state.db.microTask.deleteMany({ where: { userId: { in: [userId, otherId] } } })
    await state.db.balanceWheelConfig.deleteMany({ where: { id: configId, expertId } })
    await state.db.user.deleteMany({ where: { id: { in: [userId, otherId] } } })
    await state.db.expert.deleteMany({ where: { id: expertId } })
    await state.db.$disconnect()
  }, 30000)
  it('serializes concurrent first submissions, preserves ownership, and rejects retries', async () => {
    await assertTarget()
    const scores = spheres.map((categoryId, i) => ({ categoryId, score: i + 1 }))
    const input = { userId, expertId, balanceConfigId: configId, scores, userContext: { name: 'Test', email: null, phone: null, age: null }, firstFreeOnly: true }
    await expect(execute({ ...input, scores: scores.map((s, i) => i ? s : { ...s, score: 11 }) })).rejects.toThrow('wheel_invalid_score')
    expect(await state.db.userBalanceEntry.count({ where: { userId } })).toBe(0)
    let aiLockProbeSucceeded = false
    state.generate.mockImplementationOnce(async () => {
      await state.db.$transaction(async (tx: any) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE NOWAIT`
        aiLockProbeSucceeded = true
      })
      return { analysis: 'test', diagnosis: 'test', personalityProfile: {}, trajectoryPrediction: {}, actionPlan: [], adaptiveMissions: [] }
    })
    await expect(execute({ ...input, balanceConfigId: randomUUID() })).rejects.toThrow()
    expect(aiLockProbeSucceeded).toBe(true)
    expect(await state.db.userBalanceEntry.count({ where: { userId } })).toBe(0)
    state.generate.mockClear()
    const results = await Promise.allSettled([execute(input), execute(input)])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1)
    const records = await state.db.userBalanceEntry.findMany({ where: { userId } })
    expect(records).toHaveLength(1)
    for (const s of scores) expect(records[0].scores[s.categoryId]).toBe(s.score)
    expect(records[0].userId).toBe(userId)
    await expect(execute(input)).rejects.toThrow('wheel_first_free_consumed')
    expect(state.notify).toHaveBeenCalledTimes(1)
    expect(state.generate).toHaveBeenCalledTimes(3)
    await expect(execute({ ...input, userId: otherId })).resolves.toBeDefined()
    expect(await state.db.userBalanceEntry.count({ where: { userId: otherId } })).toBe(1)
    await expect(execute({ ...input, userId: otherId, firstFreeOnly: false })).resolves.toBeDefined()
    expect(await state.db.userBalanceEntry.count({ where: { userId: otherId } })).toBe(1)
  }, 30000)
})
