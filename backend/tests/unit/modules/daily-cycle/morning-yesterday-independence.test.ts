import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'

const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn(), queue: vi.fn() }))
vi.mock('@/db/client.js', () => { const prisma = {
  user: { findUnique: vi.fn().mockResolvedValue({ expertId: 'expert' }), update: vi.fn().mockResolvedValue({}) },
  dailyEntry: { findUnique: mocks.findUnique, upsert: mocks.upsert },
  dailyAnswer: { findMany: vi.fn().mockResolvedValue([]) },
  microTask: { findMany: vi.fn().mockResolvedValue([]) },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(async (fn: any) => fn(prisma)),
}; return { prisma } })
vi.mock('@/lib/db/dailyCache.js', () => ({ getCachedEntryByDate: vi.fn(), getCachedDailyHistory: vi.fn(), getCachedTodayEntry: vi.fn(), invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedTodayEntry: vi.fn(), setCachedEntryByDate: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: vi.fn(), updateUserState: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: vi.fn().mockResolvedValue(null) }))
vi.mock('@/modules/daily-cycle/service.js', async () => ({
  ...(await import('@/modules/daily-cycle/session.ts')),
  queueMorningMicroTaskGeneration: mocks.queue,
}))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onDailyEntryCreated: vi.fn() } }))

import { upsertEntry } from '@/modules/daily-cycle/controller.ts'

let rows: Record<string, any>
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-25T12:00:00Z'))
  vi.clearAllMocks()
  rows = { '2026-11-24': { id: 'yesterday', status: DayStatus.IN_PROGRESS, content: { morning: { identity: 'saved yesterday' } }, lateCompletedAt: null, createdAt: new Date('2026-11-24T12:00:00Z') } }
  mocks.findUnique.mockImplementation(async ({ where }) => rows[where.userId_date.date.toISOString().slice(0, 10)] ?? null)
  mocks.upsert.mockImplementation(async ({ where, create, update }) => {
    const key = where.userId_date.date.toISOString().slice(0, 10)
    rows[key] = rows[key] ? { ...rows[key], ...update } : { id: `entry-${key}`, createdAt: new Date(), ...create }
    return rows[key]
  })
})
afterEach(() => vi.useRealTimers())

async function post(date: string, finalize: boolean, answers = { identity: 'today answer' }) {
  const res = { statusCode: 200, status: vi.fn(), json: vi.fn() }
  res.status.mockImplementation((status: number) => { res.statusCode = status; return res })
  await upsertEntry({ user: { id: 'user-1' }, body: { session: 'morning', date, answers, finalize } } as any, res as any)
  return res
}

it('saves today independently, retains yesterday, permits recovery, and rejects older writes', async () => {
  const yesterday = structuredClone(rows['2026-11-24'])
  const saved = await post('2026-11-25', false, { identity: 'saved answer' })
  expect(saved.statusCode).toBe(200)
  expect(mocks.queue).toHaveBeenCalledTimes(1)
  const finalized = await post('2026-11-25', true, { identity: 'saved answer', focus: 'focus answer' })
  expect(finalized.statusCode).toBe(200)
  expect(mocks.queue).toHaveBeenCalledTimes(2)
  expect(rows['2026-11-25'].content.morning).toMatchObject({ identity: 'saved answer', focus: 'focus answer' })
  expect(rows['2026-11-25'].date.toISOString().slice(0, 10)).toBe('2026-11-25')
  expect(rows['2026-11-24']).toEqual(yesterday)
  expect(mocks.queue).toHaveBeenCalledWith('user-1', 'entry-2026-11-25')
  const recovered = await post('2026-11-24', true, { identity: 'saved yesterday', focus: 'recovered' })
  expect(recovered.statusCode).toBe(200)
  expect(rows['2026-11-24'].content.morning).toMatchObject({ identity: 'saved yesterday', focus: 'recovered' })
  const old = await post('2026-11-23', true)
  expect(old.statusCode).toBe(403)
  expect(old.json).toHaveBeenCalledWith({ error: 'daily_recovery_forbidden' })
  expect(rows['2026-11-23']).toBeUndefined()
})

it('queues each repeated finalize request for the same entry', async () => {
  expect((await post('2026-11-25', true)).statusCode).toBe(200)
  expect((await post('2026-11-25', true)).statusCode).toBe(200)
  expect(mocks.queue).toHaveBeenCalledTimes(2)
  expect(mocks.queue).toHaveBeenNthCalledWith(1, 'user-1', 'entry-2026-11-25')
  expect(mocks.queue).toHaveBeenNthCalledWith(2, 'user-1', 'entry-2026-11-25')
})
