import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'

const m = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn(), entryUpsert: vi.fn(), answerUpsert: vi.fn() }))
vi.mock('@/db/client.js', () => { const prisma = {
  user: { findUnique: vi.fn().mockResolvedValue({ expertId: 'expert' }) },
  dailyEntry: { findFirst: m.findFirst, findUnique: m.findUnique, upsert: m.entryUpsert },
  dailyAnswer: { upsert: m.answerUpsert },
  $executeRaw: vi.fn(),
  $transaction: vi.fn(async (fn: any) => fn(prisma)),
}; return { prisma } })
vi.mock('@/lib/db/dailyCache.js', () => ({ getCachedEntryByDate: vi.fn(), getCachedDailyHistory: vi.fn(), getCachedTodayEntry: vi.fn(), invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedTodayEntry: vi.fn(), setCachedEntryByDate: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: vi.fn(), updateUserState: vi.fn() }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: vi.fn() }))
import { saveDailyAnswer } from '@/modules/daily-cycle/session.ts'

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T12:00:00Z')); vi.clearAllMocks()
  m.findUnique.mockResolvedValue({ id: 'yesterday', status: DayStatus.IN_PROGRESS, content: { morning: { identity: 'yesterday' } } })
  m.findFirst.mockResolvedValue({ id: 'entry', content: { morning: { identity: 'existing' } }, dayFact: null })
  m.entryUpsert.mockImplementation(async ({ update }) => ({ id: 'entry', ...update }))
  m.answerUpsert.mockResolvedValue({})
})
afterEach(() => vi.useRealTimers())

it('saves today despite unfinished yesterday, and keys recovery answers to their own date', async () => {
  const answer = { entryId: 'entry', session: 'morning' as const, questionId: 'focus', answer: 'saved', lastQuestionIndex: 2 }
  await saveDailyAnswer('user', { ...answer, date: '2026-11-25T12:00:00Z' })
  expect(m.entryUpsert.mock.calls[0][0].update.content.morning).toEqual({ identity: 'existing', focus: 'saved' })
  await saveDailyAnswer('user', { ...answer, date: '2026-11-24T12:00:00Z' })
  expect(m.answerUpsert.mock.calls[1][0].where.userId_date_questionId.date).toBe('2026-11-24')
  expect(m.answerUpsert.mock.calls[1][0].create.date).toBe('2026-11-24')
})

it('does not key a recovery answer to today', async () => {
  await saveDailyAnswer('user', { entryId: 'entry', session: 'morning', questionId: 'focus', answer: 'saved', lastQuestionIndex: 2, date: '2026-11-24T12:00:00Z' })
  expect(m.answerUpsert.mock.calls[0][0].where.userId_date_questionId.date).toBe('2026-11-24')
})

it('preserves the target day when a stale entry id belongs to another day', async () => {
  const yesterday = { id: 'yesterday', content: { morning: { identity: 'yesterday answer' } }, dayFact: 'yesterday fact' }
  const today = { id: 'today', content: { morning: { identity: 'today answer' } }, dayFact: 'today fact' }
  m.findFirst.mockImplementation(async ({ where }) => where.date ? null : yesterday)
  m.findUnique.mockResolvedValue(today)
  await saveDailyAnswer('user', { entryId: 'yesterday', session: 'morning', questionId: 'focus', answer: 'today focus', lastQuestionIndex: 2, date: '2026-11-25T12:00:00Z' })
  expect(m.entryUpsert.mock.calls[0][0].update.content.morning).toEqual({ identity: 'today answer', focus: 'today focus' })
})
