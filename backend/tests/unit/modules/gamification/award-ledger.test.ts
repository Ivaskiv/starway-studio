import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  profileUpsert: vi.fn(),
  profileUpdate: vi.fn(),
  profileFindUnique: vi.fn(),
  onXpGained: vi.fn(),
  getUserStreaks: vi.fn(),
}))

vi.mock('../../../../src/db/client.ts', () => {
  const tx = {
    gamificationAward: { createMany: mocks.createMany },
    gamificationProfile: { upsert: mocks.profileUpsert, update: mocks.profileUpdate },
  }
  return {
    prisma: {
      $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx),
      gamificationProfile: { upsert: mocks.profileUpsert, findUnique: mocks.profileFindUnique },
    },
  }
})
vi.mock('../../../../src/modules/gamification/triggers.ts', () => ({ onXpGained: mocks.onXpGained }))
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
  })

  it('grants a daily session reward once and records one ledger row with a per-day key', async () => {
    mocks.createMany.mockResolvedValue({ count: 1 })
    await rewardEngine.onDailySessionCompleted('u1', 'morning', '2026-12-27')
    expect(mocks.createMany).toHaveBeenCalledWith({
      data: [{ userId: 'u1', awardKey: 'daily:2026-12-27:morning', xp: 10, bitMind: 0, neuroGems: 0 }],
      skipDuplicates: true,
    })
    expect(mocks.profileUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.onXpGained).toHaveBeenCalledTimes(1)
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
    expect(new Set(keys).size).toBe(3)
  })
})
