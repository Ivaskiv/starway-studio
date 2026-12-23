import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'

const mocks = vi.hoisted(() => ({ find: vi.fn(), upsert: vi.fn(), update: vi.fn(), generate: vi.fn(), cache: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  user: { findUnique: vi.fn().mockResolvedValue({ expertId: 'expert' }), update: vi.fn() },
  dailyEntry: { findUnique: mocks.find, upsert: mocks.upsert, update: mocks.update },
  microTask: { findMany: vi.fn().mockResolvedValue([]) },
} }))
vi.mock('@/lib/cache/index.js', () => ({ cacheDel: vi.fn(), cacheGet: vi.fn(), cacheSet: vi.fn() }))
vi.mock('@/lib/db/dailyCache.js', () => ({ getCachedEntryByDate: vi.fn(), getCachedDailyHistory: vi.fn(), getCachedTodayEntry: vi.fn(), invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedTodayEntry: vi.fn(), setCachedEntryByDate: mocks.cache }))
vi.mock('@/modules/microTask/service.js', () => ({ generateMicroTasksFromEntry: mocks.generate, completeMicroTask: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: vi.fn(), updateUserState: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: vi.fn() }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onDailyEntryCreated: vi.fn() } }))

import { upsertEntry } from '@/modules/daily-cycle/controller.ts'

let row: any
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-25T12:00:00Z'))
  vi.clearAllMocks()
  row = { id: 'entry', userId: 'user', date: new Date('2026-11-25T12:00:00Z'), createdAt: new Date('2026-11-25T08:00:00Z'), status: DayStatus.COMPLETED, dayFact: 'saved', aiAnalysis: 'saved analysis', content: { morning: { identity: 'saved', focus: 'focus' }, evening: { win: 'saved win' }, morningMeta: { completedAt: 'morning time', custom: 'retained' }, finalizedSession: 'evening', finalizedAt: 'evening time', analysis: { insight: 'saved' } } }
  mocks.find.mockImplementation(async ({ select }) => select ? Object.fromEntries(Object.keys(select).map(key => [key, structuredClone(row[key])])) : structuredClone(row))
  mocks.upsert.mockImplementation(async ({ update }) => { row = { ...row, ...update }; return structuredClone(row) })
  mocks.update.mockImplementation(async ({ data }) => { row = { ...row, ...data }; return structuredClone(row) })
  mocks.generate.mockResolvedValue([{ id: 'generated' }])
})
afterEach(() => vi.useRealTimers())

async function post(regenerateMicroTasks = false) {
  const res = { statusCode: 200, status: vi.fn(), json: vi.fn() }
  res.status.mockImplementation((status: number) => { res.statusCode = status; return res })
  await upsertEntry({ user: { id: 'user' }, body: { session: 'morning', date: '2026-11-25', answers: { identity: 'stale answer' }, regenerateMicroTasks } } as any, res as any)
  return res
}

it('does not generate without selection or rewrite a finalized entry', async () => {
  const original = structuredClone(row)
  expect((await post()).statusCode).toBe(200)
  expect(row).toEqual(original)
  expect(mocks.upsert).not.toHaveBeenCalled()
  await vi.runAllTimersAsync()
  expect(mocks.generate).not.toHaveBeenCalled()
})

it('regenerates once, preserving finalized data and caching the complete entry', async () => {
  const original = structuredClone(row)
  expect((await post(true)).statusCode).toBe(200)
  expect(mocks.upsert).not.toHaveBeenCalled()
  expect(mocks.generate).toHaveBeenCalledWith('user', 'entry', { replaceExisting: true })
  expect(row).toEqual({ ...original, content: { ...original.content, morningMeta: { ...original.content.morningMeta, microTasksRegeneratedAt: expect.any(String) } } })
  expect(mocks.cache).toHaveBeenLastCalledWith('user', original.date, row)
  expect((await post(true)).statusCode).toBe(409)
  expect(mocks.generate).toHaveBeenCalledTimes(1)
})
