import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  entry: vi.fn(), user: vi.fn(), tasks: vi.fn(), profile: vi.fn(), wheel: vi.fn(), streak: vi.fn(),
  map: vi.fn(),
  lock: vi.fn(), query: vi.fn(), findFirst: vi.fn(), lockedTasks: vi.fn(), create: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn(), transaction: vi.fn(), notify: vi.fn(), ai: vi.fn(), fallback: vi.fn(),
}))
vi.mock('@/db/client.js', () => ({ prisma: {
  dailyEntry: { findUnique: db.entry }, user: { findUnique: db.user }, microTask: { findMany: db.tasks, deleteMany: db.deleteMany, updateMany: db.updateMany, create: db.create },
  gamificationProfile: { findUnique: db.profile }, userBalanceEntry: { findFirst: db.wheel }, streak: { findUnique: db.streak },
  annualStrategyMap: { findUnique: db.map },
  $transaction: db.transaction,
} }))
vi.mock('@/lib/cache/index.js', () => ({ cacheDel: vi.fn() }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendNewMicroTasks: db.notify } }))
vi.mock('@/modules/microTask/ai.js', () => ({ buildFallbackTasks: db.fallback, generateTasksWithAi: db.ai, clearUnusableTaskGeneration: vi.fn() }))
import { generateMicroTasksFromEntry } from '@/modules/microTask/repository.js'
import { buildDueDate } from '@/modules/microTask/helpers.js'

beforeEach(() => {
  vi.resetAllMocks()
  db.map.mockResolvedValue(null)
  db.entry.mockResolvedValue({ id: 'entry', userId: 'user', date: new Date(), content: { morning: { focus: 'focus' } } })
  db.user.mockResolvedValue({ id: 'user', firstName: 'Name', expertId: null })
  db.tasks.mockResolvedValue([])
  db.profile.mockResolvedValue(null); db.wheel.mockResolvedValue(null); db.streak.mockResolvedValue(null)
  db.fallback.mockReturnValue([{ title: 'task', steps: ['step'], daysToComplete: 1 }])
  db.ai.mockResolvedValue({ tasks: [{ title: 'task', insight: 'why', steps: ['step'], durationDays: 1 }], raw: '' })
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

it('preserves a user-set deadline even when it equals the original deadline', async () => {
  const now = new Date()
  const task = { id: 'x', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: JSON.stringify({ userSetDueAt: true }), response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([task]).mockResolvedValueOnce([])
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.ai).not.toHaveBeenCalled()
  expect(db.transaction).not.toHaveBeenCalled()
})

it('rechecks a user-set deadline after the regeneration row lock', async () => {
  const now = new Date()
  const task = { id: 'x', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
  db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([task]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
  db.lockedTasks.mockResolvedValue([{ ...task, aiContext: JSON.stringify({ userSetDueAt: true }) }])
  await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
  expect(db.deleteMany).not.toHaveBeenCalled()
  expect(db.create).not.toHaveBeenCalled()
})

it('does not present a wheel score or morning identity as a user-reported obstacle', async () => {
  db.entry.mockResolvedValue({ id: 'entry', userId: 'user', date: new Date(), content: { morning: { identity: 'Спокійна', focus: 'Проєкт' } } })
  db.wheel.mockResolvedValue({ scores: { energy: 2 } })
  db.findFirst.mockResolvedValue({ id: 'already-created' })
  await generateMicroTasksFromEntry('user', 'entry')
  expect(db.ai).toHaveBeenCalledOnce()
  expect(db.ai.mock.calls[0][0]).toMatchObject({ userPain: '', userState: 'Спокійна', userGoal: 'Проєкт', weakSpheres: ['energy (2)'] })
})

it('returns existing active tasks without generating when both automatic slots are occupied', async () => {
  const now = new Date()
  const task = (id: string) => ({ id, userId: 'user', title: id, description: null, why: null, steps: [], stepsCompleted: [], sphere: 'growth', priority: 'medium', xpReward: 20, daysToComplete: 1, status: 'active', isCompleted: false, createdAt: now, updatedAt: now, dueAt: null, completedAt: null })
  const tasks = [task('previous-1'), task('previous-2')]
  db.tasks.mockResolvedValueOnce(tasks).mockResolvedValueOnce([]).mockResolvedValueOnce(tasks)
  const onExisting = vi.fn()
  const result = await generateMicroTasksFromEntry('user', 'entry', { onExisting })
  expect(result.map(item => item.id)).toEqual(['previous-1', 'previous-2'])
  expect(onExisting).toHaveBeenCalledOnce()
  expect(db.ai).not.toHaveBeenCalled()
  expect(db.transaction).not.toHaveBeenCalled()
  expect(db.notify).not.toHaveBeenCalled()
  expect(db.tasks.mock.calls[0][0].where).toMatchObject({ isCompleted: false, completedAt: null, OR: [{ dueAt: null }, { dueAt: { gte: expect.any(Date) } }] })
})

it('does not count manual tasks toward automatic slots', async () => {
  const now = new Date()
  db.tasks.mockResolvedValueOnce([{ title: 'manual', status: 'active', sphere: 'manual', dueAt: null, createdAt: now, completedAt: null, daysToComplete: 1, aiContext: null }]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
  db.findFirst.mockResolvedValue({ id: 'concurrent' })
  await generateMicroTasksFromEntry('user', 'entry')
  expect(db.ai).toHaveBeenCalledWith(expect.objectContaining({ slotsAvailable: 2 }))
})

it('passes one available automatic slot to the generator', async () => {
  const now = new Date()
  db.tasks.mockResolvedValueOnce([{ title: 'active', status: 'active', sphere: 'growth', dueAt: null, createdAt: now, completedAt: null, daysToComplete: 1, aiContext: null }]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
  db.findFirst.mockResolvedValue({ id: 'concurrent' })
  await generateMicroTasksFromEntry('user', 'entry')
  expect(db.ai).toHaveBeenCalledWith(expect.objectContaining({ slotsAvailable: 1 }))
})

it.each([
  [1, '2026-03-28T21:59:59.999Z'],
  [2, '2026-03-29T20:59:59.999Z'],
  [7, '2026-04-03T20:59:59.999Z'],
])('persists %i calendar days in Kyiv and does not change the deadline on repeat', async (days, expected) => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-03-28T10:00:00Z'))
  try {
    db.ai.mockResolvedValue({ tasks: [{ title: 'task', insight: 'why', steps: ['step'], durationDays: days }], raw: '' })
    db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'created', createdAt: new Date(), updatedAt: new Date(), dueAt: data.dueAt, completedAt: null, why: data.why ?? null }))
    const first = await generateMicroTasksFromEntry('user', 'entry')
    expect(first[0].daysToComplete).toBe(days)
    expect(db.create.mock.calls[0][0].data).toMatchObject({ daysToComplete: days, dueAt: new Date(expected), originalDueAt: new Date(expected) })
    const saved = { ...db.create.mock.calls[0][0].data, id: 'created', createdAt: new Date(), updatedAt: new Date(), completedAt: null }
    db.tasks.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([saved]).mockResolvedValueOnce([saved]).mockResolvedValueOnce([saved])
    vi.setSystemTime(new Date('2026-03-29T10:00:00Z'))
    await generateMicroTasksFromEntry('user', 'entry')
    expect(db.create).toHaveBeenCalledOnce()
    expect(saved.dueAt).toEqual(new Date(expected))
    expect(db.updateMany.mock.calls.every(([args]) => !('dueAt' in args.data) && !('originalDueAt' in args.data))).toBe(true)
  } finally { vi.useRealTimers() }
})

it('accepts the existing daysToComplete field from the generator', async () => {
  db.ai.mockResolvedValue({ tasks: [{ title: 'task', insight: 'why', steps: [], daysToComplete: 2 }], raw: '' })
  db.findFirst.mockResolvedValue({ id: 'concurrent' })
  await generateMicroTasksFromEntry('user', 'entry')
  expect(db.ai).toHaveBeenCalledOnce()
  expect(db.lock).toHaveBeenCalledOnce()
})

it.each([0, 8, 1.5, '2', null])('does not persist an invalid generated duration %s', async durationDays => {
  db.ai.mockResolvedValue({ tasks: [{ title: 'task', insight: 'why', steps: ['step'], durationDays }], raw: '' })
  db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'new', createdAt: new Date(), updatedAt: new Date(), completedAt: null }))
  const titles = (await generateMicroTasksFromEntry('user', 'entry')).map(item => item.title)
  expect(titles).not.toContain('task')
  for (const call of db.create.mock.calls) expect(call[0].data.daysToComplete).toBe(1)
})

it('uses the Kyiv calendar across the autumn clock change', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-10-24T10:00:00Z'))
    expect(buildDueDate(2).toISOString()).toBe('2026-10-25T21:59:59.999Z')
    expect(buildDueDate(7).toISOString()).toBe('2026-10-30T21:59:59.999Z')
  } finally { vi.useRealTimers() }
})

it('uses the validated duration for an explicit replacement', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-03-28T10:00:00Z'))
    const now = new Date()
    const active = { id: 'existing', status: 'active', isCompleted: false, generatedFromEntryId: 'entry', createdAt: now, dueAt: now, originalDueAt: now, completedAt: null, stepsCompleted: [false], aiContext: null, response: null }
    db.tasks.mockResolvedValueOnce([]).mockResolvedValueOnce([active]).mockResolvedValueOnce([])
    db.lockedTasks.mockResolvedValue([active])
    db.ai.mockResolvedValue({ tasks: [{ title: 'replacement', insight: 'why', steps: [], durationDays: 7 }], raw: '' })
    db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'new', createdAt: now, updatedAt: now, completedAt: null }))
    await generateMicroTasksFromEntry('user', 'entry', { replaceExisting: true })
    expect(db.create.mock.calls[0][0].data).toMatchObject({ daysToComplete: 7, dueAt: new Date('2026-04-03T20:59:59.999Z'), originalDueAt: new Date('2026-04-03T20:59:59.999Z') })
  } finally { vi.useRealTimers() }
})


it("passes the user's confirmed web-map context into generation", async () => {
  db.entry.mockResolvedValue({
    id: 'entry',
    userId: 'user',
    date: new Date('2026-12-21T12:00:00.000Z'),
    content: { morning: { focus: 'Фокус дня' } },
  })
  db.map.mockResolvedValue({
    status: 'active',
    goals: [{ title: 'Власна ціль' }],
    monthlyReviews: [{ focus: 'Фокус місяця', actions: ['Крок місяця'] }],
  })
  db.findFirst.mockResolvedValue({ id: 'concurrent' })

  await generateMicroTasksFromEntry('user', 'entry')

  expect(db.map).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: 'user' },
    select: expect.objectContaining({
      monthlyReviews: expect.objectContaining({
        where: { year: 2026, month: 12, status: 'active' },
      }),
    }),
  }))
  expect(db.ai).toHaveBeenCalledWith(expect.objectContaining({
    webMapGoals: ['Власна ціль'],
    monthFocus: 'Фокус місяця',
    monthActions: ['Крок місяця'],
  }))
})

it('does not pass draft web-map data to generation', async () => {
  db.map.mockResolvedValue({
    status: 'draft',
    goals: [{ title: 'Чернетка цілі' }],
    monthlyReviews: [{ focus: 'Чернетка фокусу', actions: [] }],
  })
  db.findFirst.mockResolvedValue({ id: 'concurrent' })

  await generateMicroTasksFromEntry('user', 'entry')

  expect(db.ai).toHaveBeenCalledWith(expect.objectContaining({
    webMapGoals: [],
    monthFocus: null,
    monthActions: [],
  }))
})

it.each(['empty', 'error'])('falls back to backup daily actions when generation returns %s', async mode => {
  if (mode === 'error') db.ai.mockRejectedValue(new Error('unavailable'))
  else db.ai.mockResolvedValue({ tasks: [], raw: '' })
  db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'new', createdAt: new Date(), updatedAt: new Date(), completedAt: null }))
  const result = await generateMicroTasksFromEntry('user', 'entry')
  expect(result.length).toBeGreaterThan(0)
  expect(result.length).toBeLessThanOrEqual(2)
})

it('rejects a generated copy of an active task while retaining a distinct action', async () => {
  const now = new Date()
  db.tasks.mockResolvedValueOnce([{ title: 'Відправити лист', status: 'manual', sphere: 'manual', dueAt: null, createdAt: now, completedAt: null, daysToComplete: 1, aiContext: null }]).mockResolvedValueOnce([]).mockResolvedValueOnce([])
  db.ai.mockResolvedValue({ tasks: [
    { title: 'Продовжити: Відправити лист', insight: 'Крок', steps: [], durationDays: 1 },
    { title: 'Підготувати презентацію', insight: 'Крок', steps: [], durationDays: 1 },
  ], raw: '' })
  db.create.mockImplementation(async ({ data }) => ({ ...data, id: 'new', createdAt: now, updatedAt: now, completedAt: null }))
  const result = await generateMicroTasksFromEntry('user', 'entry')
  expect(result.map(item => item.title)).toEqual(['Підготувати презентацію'])
  expect(db.create).toHaveBeenCalledTimes(1)
})
