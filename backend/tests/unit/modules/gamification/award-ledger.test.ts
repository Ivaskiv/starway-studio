import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  awardCount: vi.fn(),
  emit: vi.fn(),
  profileUpsert: vi.fn(),
  profileUpdate: vi.fn(),
  profileFindUnique: vi.fn(),
  onXpGained: vi.fn(),
  getUserStreaks: vi.fn(),
}))

vi.mock('../../../../src/db/client.ts', () => {
  const tx = {
    gamificationAward: { createMany: mocks.createMany, count: mocks.awardCount },
    gamificationProfile: { upsert: mocks.profileUpsert, update: mocks.profileUpdate },
  }
  return {
    prisma: {
      $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
      gamificationProfile: { upsert: mocks.profileUpsert, findUnique: mocks.profileFindUnique },
      gamificationAward: { count: mocks.awardCount, findFirst: vi.fn() },
    },
  }
})
vi.mock('../../../../src/modules/gamification/triggers.ts', () => ({ onXpGained: mocks.onXpGained }))
vi.mock('../../../../src/modules/gamification/rhythm.ts', () => ({
  getRhythm: async () => ({ current: 1, record: 1, runStart: '2026-12-27', activeToday: true, week: [] }),
  journalToday: () => '2026-12-28',
}))
vi.mock('../../../../src/services/notifications/NotificationService.ts', () => ({ notificationService: { emit: mocks.emit } }))
vi.mock('../../../../src/modules/streak/service.ts', () => ({ getUserStreaks: mocks.getUserStreaks }))

import { rewardEngine } from '../../../../src/modules/gamification/reward.engine.ts'

const profile = { id: 'p', userId: 'u1', bitMind: 0, mindXP: 10, neuroGems: 0, level: 1 }

describe('reward award ledger', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.profileUpsert.mockResolvedValue(profile)
    mocks.profileUpdate.mockResolvedValue(profile)
    mocks.profileFindUnique.mockResolvedValue(profile)
    mocks.getUserStreaks.mockResolvedValue([])
    mocks.awardCount.mockResolvedValue(1)
  })

  it('grants a daily session reward once and records one ledger row with a per-day key', async () => {
    mocks.createMany.mockResolvedValue({ count: 1 })
    await rewardEngine.onDailySessionCompleted('u1', 'morning', '2026-12-27')
    expect(mocks.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', awardKey: 'daily:2026-12-27:morning', xp: 5, bitMind: 0, neuroGems: 0 }],
      skipDuplicates: true,
    })
    expect(mocks.profileUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.onXpGained).toHaveBeenCalledTimes(1)
  })

  it('gives the day-completed points only once both sessions are rewarded', async () => {
    mocks.createMany.mockResolvedValue({ count: 1 })
    mocks.awardCount.mockResolvedValue(2)
    await rewardEngine.onDailySessionCompleted('u1', 'evening', '2026-12-27')
    const keys = mocks.createMany.mock.calls.map(([arg]) => arg.data[0].awardKey)
    expect(keys).toContain('daily:2026-12-27:day')
    expect(mocks.createMany.mock.calls.find(([arg]) => arg.data[0].awardKey.endsWith(':day'))?.[0].data[0].xp).toBe(5)
  })

  it('reports the points credited by the call, and 0 when already credited', async () => {
    mocks.createMany.mockResolvedValue({ count: 1 })
    mocks.awardCount.mockResolvedValue(1)
    await expect(rewardEngine.onDailySessionCompleted('u1', 'evening', '2026-12-27')).resolves.toBe(5)
    mocks.awardCount.mockResolvedValue(2)
    await expect(rewardEngine.onDailySessionCompleted('u1', 'evening', '2026-12-28')).resolves.toBe(10)
    mocks.createMany.mockResolvedValue({ count: 0 })
    await expect(rewardEngine.onDailySessionCompleted('u1', 'evening', '2026-12-28')).resolves.toBe(0)
  })

  it('gives nothing for saving an entry', async () => {
    await rewardEngine.onDailySessionCompleted('u1', 'entry', '2026-12-27')
    expect(mocks.createMany).not.toHaveBeenCalled()
  })

  it('grants nothing when the same day and session was already rewarded from any channel', async () => {
    mocks.createMany.mockResolvedValue({ count: 0 })
    await rewardEngine.onDailySessionCompleted('u1', 'morning', '2026-12-27')
    expect(mocks.profileUpdate).not.toHaveBeenCalled()
    expect(mocks.onXpGained).not.toHaveBeenCalled()
  })

  it('keeps morning, evening and different days as separate rewards', async () => {
    mocks.createMany.mockResolvedValue({ count: 1 })
    await rewardEngine.onDailySessionCompleted('u1', 'morning', '2026-12-27')
    await rewardEngine.onDailySessionCompleted('u1', 'evening', '2026-12-27')
    await rewardEngine.onDailySessionCompleted('u1', 'morning', '2026-12-28')
    const keys = mocks.createMany.mock.calls.map(([arg]) => arg.data[0].awardKey)
    expect(new Set(keys).size).toBeGreaterThanOrEqual(3)
    expect(keys).toEqual(expect.arrayContaining(['daily:2026-12-27:morning', 'daily:2026-12-27:evening', 'daily:2026-12-28:morning']))
  })

  it('stops at the per-day limit of an event', async () => {
    const { applyRewardInTransaction } = await import('../../../../src/modules/gamification/service.ts')
    mocks.awardCount.mockResolvedValue(2)
    const tx = { gamificationAward: { createMany: mocks.createMany, count: mocks.awardCount }, gamificationProfile: { upsert: mocks.profileUpsert, update: mocks.profileUpdate } }
    const result = await applyRewardInTransaction(tx as never, 'u1', { xp: 20 }, { awardKey: 'practice:2026-12-28:s3', limit: { prefix: 'practice:2026-12-28:', max: 2 } })
    expect(result).toBeNull()
    expect(mocks.createMany).not.toHaveBeenCalled()
  })
})
