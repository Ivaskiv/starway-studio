import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DayStatus } from '@starway/db/prisma-client'
const db = vi.hoisted(() => {
  const row: any = { id: 'entry', status: 'IN_PROGRESS', createdAt: new Date('2026-11-25T10:00:00Z'), content: { morning: { focus: 'focus' } } }
  const entries = { findUnique: vi.fn(async () => structuredClone(row)), upsert: vi.fn(async ({ update }: any) => Object.assign(row, update)) }
  const answers = { findMany: vi.fn(async () => []) }
  const tx = { dailyEntry: entries, dailyAnswer: answers, $executeRaw: vi.fn(async () => 1) }
  return { row, user: { findUnique: vi.fn(async () => ({ expertId: 'expert' })), update: vi.fn(async () => ({})) }, dailyEntry: entries, dailyAnswer: answers, microTask: { findMany: vi.fn(async () => [{ id: 'task', title: 'Дія', status: 'done', isCompleted: true, generatedFromEntryId: 'entry', createdAt: new Date('2026-11-25T10:00:00Z') }]) }, microTaskResponse: { findMany: vi.fn() }, strategyGoal: { findMany: vi.fn() }, $transaction: vi.fn(async (fn: any) => fn(tx)) }
})
const analyze = vi.hoisted(() => vi.fn(async (_input: any) => ({ main_insight: 'test' })))
vi.mock('@/db/client.js', () => ({ prisma: db }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: analyze }))
vi.mock('@/lib/db/dailyCache.js', () => ({ invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedEntryByDate: vi.fn() }))
vi.mock('@/modules/daily-cycle/entry.js', () => ({ syncUserStateFromEntry: vi.fn() }))
import { saveDailySession } from '@/modules/daily-cycle/session.ts'
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T18:00:00Z')); vi.clearAllMocks(); Object.assign(db.row, { status: DayStatus.IN_PROGRESS, content: { morning: { focus: 'focus' } } }); db.microTaskResponse.findMany.mockResolvedValue([]); db.strategyGoal.findMany.mockResolvedValue([]) })
afterEach(() => vi.useRealTimers())
const finish = () => saveDailySession('user', { session: 'evening', date: '2026-11-25T12:00:00Z', answers: { win: 'win' }, finalize: true })
it('passes only the owner’s completed and consented results for the Kyiv day, plus canonical goal progress', async () => {
  const task = { id: 'task', title: 'Дія', status: 'done', isCompleted: true, userId: 'user' }
  db.microTaskResponse.findMany.mockResolvedValue([
    { userId: 'user', microTaskId: 'task', completed: true, allowAnalysis: true, completedAt: new Date('2026-11-24T22:30:00Z'), reflection: 'allowed', microTask: task },
    { userId: 'user', microTaskId: 'other', completed: true, allowAnalysis: false, completedAt: new Date('2026-11-25T12:00:00Z'), reflection: 'private', microTask: { ...task, id: 'other' } },
    { userId: 'user', microTaskId: 'draft', completed: false, allowAnalysis: true, completedAt: new Date('2026-11-25T12:00:00Z'), reflection: 'draft', microTask: { ...task, id: 'draft' } },
    { userId: 'other-user', microTaskId: 'foreign', completed: true, allowAnalysis: true, completedAt: new Date('2026-11-25T12:00:00Z'), reflection: 'foreign', microTask: { ...task, id: 'foreign', userId: 'other-user' } },
    { userId: 'user', microTaskId: 'old', completed: true, allowAnalysis: true, completedAt: new Date('2026-11-24T20:00:00Z'), reflection: 'yesterday', microTask: { ...task, id: 'old' } },
  ])
  db.strategyGoal.findMany.mockResolvedValue([{ title: 'Ціль', progress: 42, status: 'active', updatedAt: new Date('2026-11-25T12:00:00Z') }, { title: 'future-goal', progress: 90, status: 'active', updatedAt: new Date('2026-11-25T22:30:00Z') }])
  await finish()
  const context = analyze.mock.calls[0][0]
  expect(context).toMatchObject({ morning: { focus: 'focus' }, evening: { win: 'win' }, tasks: [{ text: 'Дія', completed: true, status: 'done', result: 'allowed' }], goalsProgress: [{ title: 'Ціль', progress: 42, status: 'active' }] })
  expect(JSON.stringify(context)).not.toMatch(/private|draft|foreign|yesterday|future-goal/)
  expect(db.microTaskResponse.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'user', completed: true, allowAnalysis: true, microTask: { userId: 'user' } })
  expect(db.strategyGoal.findMany.mock.calls[0][0].where).toMatchObject({ map: { userId: 'user' } })
  await finish()
  expect(analyze).toHaveBeenCalledTimes(1)
})
it('continues without results when the response table is not deployed', async () => {
  db.microTaskResponse.findMany.mockRejectedValue({ code: 'P2021', meta: { table: 'public.MicroTaskResponse' } })
  await expect(finish()).resolves.toBeTruthy()
  expect(analyze).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(analyze.mock.calls[0][0])).not.toContain('result')
})
