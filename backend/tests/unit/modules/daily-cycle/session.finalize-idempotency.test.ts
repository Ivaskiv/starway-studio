import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'

const mocks = vi.hoisted(() => ({ findEntry: vi.fn(), upsert: vi.fn(), analysis: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  user: { findUnique: vi.fn().mockResolvedValue({ expertId: 'expert' }), update: vi.fn() },
  dailyEntry: { findUnique: mocks.findEntry, upsert: mocks.upsert },
  microTask: { findMany: vi.fn().mockResolvedValue([]) },
} }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: mocks.analysis }))
vi.mock('@/lib/db/dailyCache.js', () => ({ invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedEntryByDate: vi.fn() }))
vi.mock('@/modules/daily-cycle/entry.js', () => ({ ensureYesterdayResolvedForToday: vi.fn(), syncUserStateFromEntry: vi.fn() }))

import { saveDailySession } from '@/modules/daily-cycle/session.ts'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-22T12:00:00Z')); vi.clearAllMocks() })
afterEach(() => vi.useRealTimers())

it('preserves an already finalized late evening on retry', async () => {
  const existing = { id: 'entry', status: DayStatus.COMPLETED_LATE, createdAt: new Date('2026-11-21T12:00:00Z'), content: { evening: { win: 'original' }, finalizedAt: '2026-11-22T09:00:00Z', finalizedSession: 'evening', analysis: { insight: 'original' } }, aiAnalysis: 'original analysis' }
  mocks.findEntry.mockResolvedValue(existing)
  mocks.analysis.mockResolvedValue({ insight: 'new' })
  mocks.upsert.mockImplementation(async ({ update }) => ({ ...existing, ...update }))
  const result = await saveDailySession('user', { session: 'evening', date: '2026-11-21', answers: { win: 'changed' }, finalize: true })
  expect(result).toEqual(existing)
  expect(mocks.upsert).not.toHaveBeenCalled()
  expect(mocks.analysis).not.toHaveBeenCalled()
})
