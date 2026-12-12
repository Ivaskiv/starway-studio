import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), save: vi.fn(), queue: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { dailyEntry: { findUnique: mocks.findUnique } } }))
vi.mock('@/lib/db/dailyCache.js', () => ({ getCachedEntryByDate: vi.fn(), getCachedDailyHistory: vi.fn(), getCachedTodayEntry: vi.fn(), invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedTodayEntry: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: vi.fn(), updateUserState: vi.fn() }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/daily-cycle/service.js', () => ({ saveDailySession: mocks.save, queueMorningMicroTaskGeneration: mocks.queue }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onDailyEntryCreated: vi.fn() } }))

import { ensureYesterdayResolvedForToday } from '@/modules/daily-cycle/entry.ts'
import { upsertEntry } from '@/modules/daily-cycle/controller.ts'

describe('daily recovery boundary', () => {
  const now = new Date('2026-11-21T12:00:00.000Z')
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); vi.clearAllMocks() })
  afterEach(() => vi.useRealTimers())

  it.each([
    ['no yesterday entry', null, true],
    ['unfinished yesterday', { status: DayStatus.IN_PROGRESS, content: {}, lateCompletedAt: null }, false],
    ['completed yesterday', { status: DayStatus.COMPLETED, content: {}, lateCompletedAt: null }, true],
    ['skipped yesterday', { status: DayStatus.SKIPPED, content: {}, lateCompletedAt: null }, true],
  ])('%s', async (_label, entry, allowed) => {
    mocks.findUnique.mockResolvedValue(entry)
    const result = ensureYesterdayResolvedForToday('user-1', now)
    if (allowed) await expect(result).resolves.toBeUndefined()
    else await expect(result).rejects.toThrow('daily_recovery_forbidden')
    expect(mocks.findUnique).toHaveBeenCalledOnce()
    expect(mocks.findUnique.mock.calls[0][0].where.userId_date.userId).toBe('user-1')
  })

  it('returns 200 and queues the canonical morning task generation after successful save', async () => {
    mocks.findUnique.mockResolvedValue(null)
    mocks.save.mockImplementation(async (userId: string) => {
      await ensureYesterdayResolvedForToday(userId, now)
      return { id: 'entry-1' }
    })
    const res = { statusCode: 200, status: vi.fn(), json: vi.fn() }
    res.status.mockImplementation((status: number) => { res.statusCode = status; return res })
    await upsertEntry({ user: { id: 'user-1' }, body: { session: 'morning', date: '2026-11-21', answers: { identity: 'answer' }, finalize: true } } as any, res as any)
    expect(res.statusCode).toBe(200)
    expect(res.json).toHaveBeenCalledWith({ id: 'entry-1' })
    expect(mocks.queue).toHaveBeenCalledOnce()
    expect(mocks.queue).toHaveBeenCalledWith('user-1', 'entry-1')
  })
})
