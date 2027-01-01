import express from 'express'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Server } from 'node:http'

const mocks = vi.hoisted(() => ({ entry: vi.fn(), task: vi.fn(), generate: vi.fn(), analysis: vi.fn(), finalize: vi.fn(), reward: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { dailyEntry: { findFirst: mocks.entry }, microTask: { findFirst: mocks.task } } }))
vi.mock('@/modules/auth/middleware/auth-or-bot.js', () => ({ authOrBotRequired: (req: any, res: any, next: any) => { if (!req.header('authorization')) return res.status(401).json({ error: 'Unauthorized' }); req.user = { id: 'user' }; next() } }))
vi.mock('@/modules/access/guard.js', () => ({ requireClientAccess: (_req: any, _res: any, next: any) => next() }))
vi.mock('@/core/access/behavioralAccess.js', () => ({ requireBehavioralReadAccess: () => (_req: any, _res: any, next: any) => next(), requireBehavioralWriteAccess: () => (_req: any, _res: any, next: any) => next() }))
vi.mock('@/modules/daily-cycle/service.js', () => ({
  getDailyEntryForDate: vi.fn(), getHistoricalDailyEntryForDate: vi.fn(), getOrCreateTodayEntry: vi.fn(), upsertDailyEntry: vi.fn(), saveDailySession: mocks.finalize, retryCompletedDayAnalysis: mocks.analysis, saveDailyAnswer: vi.fn(), skipDailyEntry: vi.fn(), queueMorningMicroTaskGeneration: vi.fn(), regenerateMorningMicroTaskGeneration: vi.fn(), resolveEveningMicroTasks: vi.fn(), getMicroTasks: vi.fn(), completeMicroTask: vi.fn(), getDailyEntryHistory: vi.fn(),
}))
vi.mock('@/modules/microTask/service.js', () => ({ generateMicroTasksFromEntry: mocks.generate }))
vi.mock('@/modules/gamification/reward.engine.js', () => ({ rewardEngine: { onDailyEntryCreated: mocks.reward } }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
import router from '@/modules/daily-cycle/routes.js'

let server: Server
let base: string
beforeAll(async () => {
  const app = express().use(express.json()).use('/daily', router)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as any).port}/daily/entry/entry/microtasks/retry`
})
afterAll(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())))
beforeEach(() => { vi.resetAllMocks() })
async function retry(auth = true) {
  const response = await fetch(base, { method: 'POST', headers: auth ? { authorization: 'test' } : {} })
  return { status: response.status, body: await response.json() }
}

it('requires authentication and an entry owned by the authenticated user', async () => {
  expect((await retry(false)).status).toBe(401)
  mocks.entry.mockResolvedValue(null)
  expect(await retry()).toEqual({ status: 404, body: { error: 'entry_not_found' } })
  expect(mocks.entry).toHaveBeenCalledWith({ where: { id: 'entry', userId: 'user' }, select: { content: true } })
  expect(mocks.generate).not.toHaveBeenCalled()
})
it('rejects an entry without a finalized morning even if the evening is finalized', async () => {
  mocks.entry.mockResolvedValue({ content: { morning: { focus: 'saved' }, finalizedSession: 'evening', eveningMeta: { completedAt: 'time' } } })
  expect(await retry()).toEqual({ status: 409, body: { error: 'morning_not_finalized' } })
  expect(mocks.generate).not.toHaveBeenCalled()
})
it('generates without replacement and leaves all session data untouched; a retry reports existing tasks', async () => {
  const entry = { content: { morning: { focus: 'saved' }, morningMeta: { completedAt: 'time', channel: 'web' }, analysis: { text: 'saved' }, finalizedSession: 'morning' }, status: 'saved', aiAnalysis: 'saved', dayFact: 'saved' }
  const original = structuredClone(entry)
  mocks.entry.mockResolvedValue(entry)
  mocks.task.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'task' }).mockResolvedValueOnce({ id: 'task' })
  mocks.generate.mockResolvedValue([{ id: 'task' }])
  expect(await retry()).toEqual({ status: 200, body: { result: 'completed' } })
  expect(await retry()).toEqual({ status: 200, body: { result: 'already_existing' } })
  expect(mocks.generate).toHaveBeenCalledExactlyOnceWith('user', 'entry', { replaceExisting: false, onExisting: expect.any(Function) })
  expect(entry).toEqual(original)
})
it('reports a concurrent winner and reports failure when no linked tasks exist or generation throws', async () => {
  mocks.entry.mockResolvedValue({ content: { morningMeta: { completedAt: 'time' } } })
  mocks.task.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'other' }).mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
  mocks.generate.mockImplementationOnce(async (_user, _entry, options) => { options.onExisting(); return [] }).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('generation failed'))
  expect(await retry()).toEqual({ status: 200, body: { result: 'already_existing' } })
  expect(await retry()).toEqual({ status: 500, body: { result: 'failed' } })
  expect(await retry()).toEqual({ status: 500, body: { result: 'failed' } })
})

it('accepts existing active tasks from an earlier entry when generation has no slots', async () => {
  mocks.entry.mockResolvedValue({ content: { morningMeta: { completedAt: 'time' } } })
  mocks.task.mockResolvedValue(null)
  mocks.generate.mockImplementation(async (_user, _entry, options) => { options.onExisting(); return [{ id: 'older-1' }, { id: 'older-2' }] })
  expect(await retry()).toEqual({ status: 200, body: { result: 'already_existing' } })
})

it('analysis retry uses its separate owner without submit or XP', async () => {
  mocks.analysis.mockResolvedValue({ id: 'entry', status: 'COMPLETED', aiAnalysis: 'saved' })
  const response = await fetch(base.replace('/microtasks/retry', '/analysis/retry'), { method: 'POST', headers: { authorization: 'test' } })
  expect(response.status).toBe(200)
  expect(mocks.analysis).toHaveBeenCalledExactlyOnceWith('user', 'entry')
  expect(mocks.finalize).not.toHaveBeenCalled()
  expect(mocks.reward).not.toHaveBeenCalled()
  expect(mocks.generate).not.toHaveBeenCalled()
})
