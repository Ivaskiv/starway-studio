import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => {
  let row: any
  let answers: Record<string, string>
  let tail = Promise.resolve()
  const entry = {
    findFirst: vi.fn(async () => structuredClone(row)),
    findUnique: vi.fn(async () => structuredClone(row)),
    upsert: vi.fn(async ({ update }: any) => { row = { ...row, ...structuredClone(update) }; return structuredClone(row) }),
  }
  const dailyAnswer = {
    upsert: vi.fn(async ({ create }: any) => { answers[create.questionId] = create.answer }),
    findMany: vi.fn(async ({ where }: any) => Object.entries(answers).filter(([id]) => where.questionId.in.includes(id)).map(([questionId, answer]) => ({ questionId, answer }))),
  }
  const tx = { dailyEntry: entry, dailyAnswer, $executeRaw: vi.fn(async () => 1) }
  return {
    user: { findUnique: vi.fn(async () => ({ expertId: 'expert' })), update: vi.fn(async () => ({})) }, microTask: { findMany: vi.fn(async () => []) }, microTaskResponse: { findMany: vi.fn(async () => []) }, strategyGoal: { findMany: vi.fn(async () => []) }, dailyEntry: entry, dailyAnswer, lock: tx.$executeRaw,
    $transaction: vi.fn(async (fn: any) => {
      let release!: () => void
      const previous = tail; tail = new Promise<void>(resolve => { release = resolve })
      await previous
      const oldRow = structuredClone(row); const oldAnswers = { ...answers }
      try { return await fn(tx) } catch (error) { row = oldRow; answers = oldAnswers; throw error } finally { release() }
    }),
    reset() { row = { id: 'entry', content: { morning: { prior: 'kept' } }, dayFact: null }; answers = {}; tail = Promise.resolve() },
    snapshot() { return { row: structuredClone(row), answers: { ...answers } } },
  }
})
vi.mock('@/db/client.js', () => ({ prisma: db }))
vi.mock('@/lib/db/dailyCache.js', () => ({ getCachedEntryByDate: vi.fn(), getCachedDailyHistory: vi.fn(), getCachedTodayEntry: vi.fn(), invalidateDailyHistoryCache: vi.fn(), invalidateDayCache: vi.fn(), setCachedTodayEntry: vi.fn(), setCachedEntryByDate: vi.fn() }))
vi.mock('@/modules/ai-mentor/state.service.js', () => ({ isOpenAIQuotaError: vi.fn(), updateUserState: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: vi.fn() }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ updateCrossChannelUserState: vi.fn() }))
vi.mock('@/modules/daily-cycle/ai.js', () => ({ generateDailyAiAnalysis: vi.fn() }))
import { saveDailyAnswer, saveDailySession } from '@/modules/daily-cycle/session.ts'

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T12:00:00Z')); vi.clearAllMocks(); db.reset() })
afterEach(() => vi.useRealTimers())

it('preserves both answers saved concurrently for the same day', async () => {
  const base = { entryId: 'entry', session: 'morning' as const, date: '2026-11-25T12:00:00Z', lastQuestionIndex: 2 }
  await Promise.all([
    saveDailyAnswer('user', { ...base, questionId: 'first', answer: 'one' }),
    saveDailyAnswer('user', { ...base, questionId: 'second', answer: 'two' }),
  ])
  expect(db.snapshot().row.content.morning).toEqual({ prior: 'kept', first: 'one', second: 'two' })
  expect(db.snapshot().answers).toEqual({ first: 'one', second: 'two' })
  expect(db.lock).toHaveBeenCalledTimes(2)
  expect(db.lock.mock.calls[0][0].join('?')).toBe('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
  expect(db.lock.mock.calls[0][1]).toBe(db.lock.mock.calls[1][1])
  await saveDailyAnswer('user', { ...base, questionId: 'first', answer: 'one' })
  expect(db.snapshot().answers).toEqual({ first: 'one', second: 'two' })
  expect(db.snapshot().row.content.morning).toEqual({ prior: 'kept', first: 'one', second: 'two' })
})

it('rolls back the entry when the answer write fails', async () => {
  db.dailyAnswer.upsert.mockRejectedValueOnce(new Error('write failed'))
  await expect(saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date: '2026-11-25T12:00:00Z', lastQuestionIndex: 1, questionId: 'first', answer: 'one' })).rejects.toThrow('write failed')
  expect(db.snapshot()).toEqual({ row: { id: 'entry', content: { morning: { prior: 'kept' } }, dayFact: null }, answers: {} })
})

it('does not erase a confirmed answer when an older morning autosave arrives later', async () => {
  const date = '2026-11-25T12:00:00Z'
  await saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date, lastQuestionIndex: 2, questionId: 'first', answer: 'confirmed' })
  await saveDailySession('user', { session: 'morning', date, answers: { prior: 'kept' } })
  expect(db.snapshot().row.content.morning).toEqual({ prior: 'kept', first: 'confirmed' })
  expect(db.snapshot().row.content.morningMeta.lastQuestionIndex).toBe(2)
})

it('does not overwrite a newer confirmed value with an older autosave value', async () => {
  const date = '2026-11-25T12:00:00Z'
  await saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date, lastQuestionIndex: 2, questionId: 'prior', answer: 'newer' })
  await saveDailySession('user', { session: 'morning', date, answers: { prior: 'kept' } })
  expect(db.snapshot().row.content.morning.prior).toBe('newer')
})

it('allows an explicit answer mutation to edit a confirmed value', async () => {
  const date = '2026-11-25T12:00:00Z'
  const base = { entryId: 'entry', session: 'morning' as const, date, lastQuestionIndex: 2, questionId: 'prior' }
  await saveDailyAnswer('user', { ...base, answer: 'first' })
  await saveDailyAnswer('user', { ...base, answer: 'edited' })
  await saveDailySession('user', { session: 'morning', date, answers: { prior: 'first' } })
  expect(db.snapshot().row.content.morning.prior).toBe('edited')
})

it('preserves a confirmed answer when an autosave overlaps it', async () => {
  const date = '2026-11-25T12:00:00Z'
  let release!: () => void; let started!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const readStarted = new Promise<void>(resolve => { started = resolve })
  db.dailyEntry.findUnique.mockImplementationOnce(async () => { const snapshot = db.snapshot().row; started(); await gate; return snapshot })
  const autosave = saveDailySession('user', { session: 'morning', date, answers: { prior: 'kept' } })
  await readStarted
  await saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date, lastQuestionIndex: 2, questionId: 'first', answer: 'confirmed' })
  release()
  await autosave
  expect(db.snapshot().row.content.morning).toEqual({ prior: 'kept', first: 'confirmed' })
  expect(db.lock).toHaveBeenCalledTimes(2)
  expect(db.lock.mock.calls[0][1]).toEqual(db.lock.mock.calls[1][1])
})

it('refuses to persist an analysis when answers change during generation', async () => {
  const { generateDailyAiAnalysis } = await import('@/modules/daily-cycle/ai.js')
  let release!: () => void; let started!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const generating = new Promise<void>(resolve => { started = resolve })
  vi.mocked(generateDailyAiAnalysis).mockImplementationOnce(async () => { started(); await gate; return null })
  const date = '2026-11-25T12:00:00Z'
  const pending = saveDailySession('user', { session: 'evening', date, answers: { win: 'old' }, finalize: true })
  await generating
  await saveDailyAnswer('user', { entryId: 'entry', session: 'evening', date, lastQuestionIndex: 1, questionId: 'win', answer: 'new' })
  release()
  await expect(pending).rejects.toThrow('daily_session_changed_during_analysis')
  expect(db.snapshot().row.content.evening.win).toBe('new')
  expect(db.snapshot().row.status).not.toBe('COMPLETED')
})

it('does not regress a completed evening on a delayed answer', async () => {
  const date = '2026-11-25T12:00:00Z'
  await saveDailySession('user', { session: 'evening', date, answers: { win: 'done' }, finalize: true })
  await saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date, lastQuestionIndex: 1, questionId: 'first', answer: 'late' })
  expect(db.snapshot().row.status).toBe('COMPLETED')
})

it('keeps the completed status when an answer waits for finalization', async () => {
  let release!: () => void; let started!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const locked = new Promise<void>(resolve => { started = resolve })
  db.lock.mockImplementationOnce(async () => { started(); await gate; return 1 })
  const date = '2026-11-25T12:00:00Z'
  const finalize = saveDailySession('user', { session: 'evening', date, answers: { win: 'done' }, finalize: true })
  await locked
  const lateAnswer = saveDailyAnswer('user', { entryId: 'entry', session: 'morning', date, lastQuestionIndex: 1, questionId: 'first', answer: 'late' })
  release()
  await Promise.all([finalize, lateAnswer])
  expect(db.snapshot().row.status).toBe('COMPLETED')
  expect(db.snapshot().answers).not.toHaveProperty('first')
})
