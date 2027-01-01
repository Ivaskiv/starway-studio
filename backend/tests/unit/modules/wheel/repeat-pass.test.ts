import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ rows: [] as any[], notify: vi.fn(async () => ({ ok: true })), tasks: vi.fn(), reward: vi.fn() }))
vi.mock('@/db/client.js', () => {
  const newestFirst = (where: any) => state.rows
    .filter(row => row.userId === where.userId && !(where.createdAt?.lt && row.createdAt >= where.createdAt.lt) && row.id !== where.id?.not)
    .sort((a, b) => b.createdAt - a.createdAt)
  const userBalanceEntry = {
    findUnique: async ({ where }: any) => state.rows.find(row => row.id === where.id) ?? null,
    findFirst: async ({ where }: any) => newestFirst(where)[0] ?? null,
    findMany: async ({ where }: any) => newestFirst(where),
    create: async ({ data }: any) => { const row = { id: randomUUID(), createdAt: new Date(), ...data }; state.rows.push(row); return row },
    update: async () => { throw new Error('a completed wheel must never be changed') },
  }
  const prisma = { userBalanceEntry, microTask: { createMany: state.tasks }, $queryRaw: async () => [{ id: 'user' }], $transaction: async (run: any) => run(prisma) }
  return { prisma }
})
vi.mock('@/modules/wheel/telegram.js', () => ({ sendWheelNotification: state.notify }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onWheelCompleted: state.reward } }))
vi.mock('@/modules/gamification/service.js', () => ({ getProfile: async () => ({}), getStreakSummary: async () => ({}), getLevelState: async () => ({ multiplier: 1, levelTitle: 'test' }) }))
vi.mock('@/modules/streak/service.js', () => ({ registerStreakActivity: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: () => false, updateUserState: vi.fn() }))
import { executeWheelWorkflow } from '@/modules/wheel/service.js'
import { WHEEL_SPHERES } from '@/modules/wheel/types.js'

const pass = (finance: number, submissionId?: string) => executeWheelWorkflow({
  userId: 'user', expertId: 'expert', balanceConfigId: 'config', submissionId,
  scores: WHEEL_SPHERES.map((categoryId, i) => ({ categoryId, score: i ? 5 : finance })),
  userContext: { name: 'Test', email: null, phone: null, age: null },
})

describe('repeated wheel', () => {
  beforeEach(() => { state.rows.length = 0; vi.clearAllMocks() })
  it('saves a new pass within the month as its own result and keeps the earlier one', async () => {
    const first = await pass(3, randomUUID())
    const kept = structuredClone(state.rows[0])
    const second = await pass(6, randomUUID())
    expect(state.rows).toHaveLength(2)
    expect(state.rows[0]).toEqual(kept)
    expect(first.insights.comparison).toBeNull()
    expect(second.insights.comparison?.rows[0]).toMatchObject({ before: 3, after: 6, change: 3 })
  })
  it('answers a repeated request with the saved pass and without new side effects', async () => {
    const id = randomUUID()
    await pass(4, id)
    const repeat = await pass(4, id)
    expect(repeat).toMatchObject({ duplicate: true, entry: { id } })
    expect(state.rows).toHaveLength(1)
    for (const effect of [state.notify, state.tasks, state.reward]) expect(effect).toHaveBeenCalledTimes(1)
  })
})
