import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  entry: vi.fn(), user: vi.fn(), tasks: vi.fn(), profile: vi.fn(), wheel: vi.fn(), streak: vi.fn(),
  lock: vi.fn(), query: vi.fn(), findFirst: vi.fn(), lockedTasks: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), transaction: vi.fn(), notify: vi.fn(), ai: vi.fn(), fallback: vi.fn(),
}))
vi.mock('@/db/client.js', () => ({ prisma: {
  dailyEntry: { findUnique: db.entry }, user: { findUnique: db.user }, microTask: { findMany: db.tasks, deleteMany: db.deleteMany, create: db.create },
  gamificationProfile: { findUnique: db.profile }, userBalanceEntry: { findFirst: db.wheel }, streak: { findUnique: db.streak },
  $transaction: db.transaction,
} }))
vi.mock('@/lib/cache/index.js', () => ({ cacheDel: vi.fn() }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendNewMicroTasks: db.notify } }))
vi.mock('@/modules/microTask/ai.js', () => ({ buildFallbackTasks: db.fallback, generateTasksWithAi: db.ai }))
import { generateMicroTasksFromEntry } from '@/modules/microTask/repository.js'

beforeEach(() => {
  vi.resetAllMocks()
  db.entry.mockResolvedValue({ id: 'entry', userId: 'user', date: new Date(), content: { morning: { focus: 'focus' } } })
  db.user.mockResolvedValue({ id: 'user', firstName: 'Name', expertId: null })
  db.tasks.mockResolvedValue([])
  db.profile.mockResolvedValue(null); db.wheel.mockResolvedValue(null); db.streak.mockResolvedValue(null)
  db.fallback.mockReturnValue([{ title: 'task', steps: ['step'], daysToComplete: 1 }])
  db.ai.mockResolvedValue({ tasks: [], raw: '' })
  db.query.mockResolvedValue([])
  db.transaction.mockImplementation(async (fn: any) => fn({ $queryRaw: db.query, $executeRaw: db.lock, microTask: { findFirst: db.findFirst, findMany: db.lockedTasks, create: db.create, deleteMany: db.deleteMany } }))
})

it('does not generate again when the entry already has a completed task', async () => {
  const onExisting = vi.fn()
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'done', status: 'done', generatedFromEntryId: 'entry', createdAt: new Date() }]).mockResolvedValueOnce([])
  await generateMicroTasksFromEntry('user', 'entry', { onExisting })
  expect(onExisting).toHaveBeenCalledOnce()
  expect(db.ai).not.toHaveBeenCalled()
  expect(db.transaction).not.toHaveBeenCalled()
  expect(db.notify).not.toHaveBeenCalled()
})

it('checks again under a transaction lock before persisting concurrent generation', async () => {
  const onExisting = vi.fn()
  db.findFirst.mockResolvedValue({ id: 'already-created' })
  await generateMicroTasksFromEntry('user', 'entry', { onExisting })
  expect(onExisting).toHaveBeenCalledOnce()
  expect(db.lock).toHaveBeenCalledOnce()
  expect(db.lock.mock.calls[0][0].join('?')).toBe('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
  expect(db.lock.mock.calls[0][1]).toBe('entry')
  expect(db.query).not.toHaveBeenCalled()
  expect(db.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: 'user', generatedFromEntryId: 'entry' }) }))
  expect(db.create).not.toHaveBeenCalled()
  expect(db.notify).not.toHaveBeenCalled()
})

it('limits explicit replacement to unfinished active tasks', async () => {
  const now = new Date()
  const active = { id: 'active', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([
    active,
    { id: 'completed', status: 'done', isCompleted: true, generatedFromEntryId: 'entry', createdAt: now },
  ]).mockResolvedValueOnce([])
  db.lockedTasks.mockResolvedValue([active])
  db.create.mockResolvedValue({ id: 'new', userId: 'user', title: 'task', description: null, why: null, steps: [], stepsCompleted: [], sphere: null, priority: 'medium', xpReward: 20, daysToComplete: 1, status: 'active', isCompleted: false, createdAt: now, updatedAt: now, dueAt: null, completedAt: null })
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.lock).toHaveBeenCalledOnce()
  expect(db.lock.mock.calls[0][0].join('?')).toBe('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
  expect(db.lock.mock.calls[0][1]).toBe('entry')
  expect(db.query).toHaveBeenCalledOnce()
  expect(db.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user', generatedFromEntryId: 'entry', id: { in: ['active'] }, status: 'active', isCompleted: false, response: { is: null } } })
})

it('performs replacement deletion and creation in one transaction and propagates insertion failure', async () => {
  const now = new Date()
  const active = { id: 'active', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([
    active,
  ]).mockResolvedValueOnce([])
  const events: string[] = []
  db.transaction.mockImplementationOnce(async (fn: any) => {
    events.push('begin')
    try {
      const result = await fn({
        $queryRaw: db.query, $executeRaw: db.lock,
        microTask: {
          findMany: async () => [active],
          deleteMany: async () => { events.push('delete') },
          create: async () => { events.push('create'); throw new Error('insert failed') },
        },
      })
      events.push('commit')
      return result
    } catch (error) {
      events.push('rollback')
      throw error
    }
  })
  await expect(generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })).rejects.toThrow('insert failed')
  expect(events).toEqual(['begin', 'delete', 'create', 'rollback'])
})

it.each([true, false])('preserves task A with a %s completed response and replaces only untouched B', async completed => {
  const now = new Date()
  const base = { status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null }
  const a = { ...base, id: 'a', response: { id: 'saved-answer', completed, reflection: 'Результат А' } }
  const b = { ...base, id: 'b', response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([a, b]).mockResolvedValueOnce([])
  db.lockedTasks.mockResolvedValue([b])
  db.create.mockResolvedValue({ ...b, id: 'new-b', userId: 'user', title: 'task', description: null, why: null, steps: [], sphere: null, priority: 'medium', xpReward: 20, daysToComplete: 1, updatedAt: now })
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.deleteMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: ['b'] }, generatedFromEntryId: 'entry', response: { is: null } }) }))
  expect(db.create).toHaveBeenCalledTimes(1)
  expect(a.response.id).toBe('saved-answer')
  expect(a.response.reflection).toBe('Результат А')
})

it('rechecks the task after the response writer wins the row lock', async () => {
  const now = new Date()
  const task = { id: 'b', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([task]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
  db.lockedTasks.mockResolvedValue([{ ...task, response: { id: 'concurrent-draft' } }])
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.deleteMany).not.toHaveBeenCalled()
  expect(db.create).not.toHaveBeenCalled()
})

it('preserves started, rescheduled and unrelated tasks', async () => {
  const now = new Date()
  const task = { id: 'x', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
  const untouched = [
    { ...task, id: 'step', stepsCompleted: [true] },
    { ...task, id: 'progress', aiContext: JSON.stringify({ progressPercent: 10 }) },
    { ...task, id: 'rescheduled', dueAt: new Date(now.getTime() + 86400000) },
  ]
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce(untouched).mockResolvedValueOnce([])
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.ai).not.toHaveBeenCalled()
  expect(db.transaction).not.toHaveBeenCalled()
  expect(db.tasks.mock.calls[1][0].where).toMatchObject({ userId: 'user', generatedFromEntryId: 'entry' })
})
