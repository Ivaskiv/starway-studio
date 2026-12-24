import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const ai = vi.hoisted(() => ({ generate: vi.fn() }))
vi.mock('@/modules/microTask/ai.js', () => ({
  generateTasksWithAi: ai.generate,
  clearUnusableTaskGeneration: vi.fn(),
}))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendNewMicroTasks: vi.fn() } }))
import { prisma } from '@/db/client.js'
import { generateMicroTasksFromEntry } from '@/modules/microTask/repository.js'
import { createResponse } from '@/modules/microTask/responses.js'

const enabled = process.env.RUN_MICROTASK_REGEN_INTEGRATION === '1'
describe.skipIf(!enabled)('microtask regeneration with PostgreSQL', () => {
  const userId = randomUUID(), expertId = randomUUID(), entryId = randomUUID()
  const due = new Date('2099-01-01T22:59:00Z')
  let a: string, b: string
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (process.env.NODE_ENV !== 'test' || process.env.STARWAY_ISOLATED_DB_TEST !== '1' || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw new Error('Unsafe test database')
    const db = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (db[0]?.name !== 'starway_payment_test') throw new Error('Unsafe connected database')
    await prisma.expert.create({ data: { id: expertId, email: `${expertId}@example.invalid`, displayName: 'Test' } })
    await prisma.user.create({ data: { id: userId, email: `${userId}@example.invalid` } })
    await prisma.dailyEntry.create({ data: { id: entryId, userId, expertId, date: new Date(), content: { morning: { focus: 'Тест' } } } })
  })
  beforeEach(async () => {
    await prisma.microTask.deleteMany({ where: { userId } })
    a = randomUUID(); b = randomUUID()
    for (const id of [a, b]) await prisma.microTask.create({ data: { id, userId, title: id === a ? 'A' : 'B', generatedFromEntryId: entryId, dueAt: due, originalDueAt: due, steps: ['Крок'], stepsCompleted: [false] } })
    ai.generate.mockReset(); ai.generate.mockResolvedValue({ tasks: [{ title: 'Нове завдання', insight: 'Причина', steps: ['Крок'], durationDays: 1 }], raw: '' })
  })
  afterAll(async () => {
    await prisma.dailyEntry.deleteMany({ where: { id: entryId, userId } })
    await prisma.user.deleteMany({ where: { id: userId } })
    await prisma.expert.deleteMany({ where: { id: expertId } })
    await prisma.$disconnect()
  })
  it('preserves both existing tasks when generation returns nothing', async () => {
    ai.generate.mockResolvedValue({ tasks: [], raw: '' })
    expect(await generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })).toEqual([])
    const tasks = await prisma.microTask.findMany({ where: { userId } })
    expect(tasks.map(item => item.id).sort()).toEqual([a, b].sort())
  })
  it.each([false, true])('preserves A and its response (completed=%s), replaces only B', async completed => {
    await createResponse({ microTaskId: a, userId, reflection: 'Результат А', completed })
    await generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })
    const tasks = await prisma.microTask.findMany({ where: { userId }, include: { response: true } })
    expect(tasks).toHaveLength(2)
    expect(tasks.find(item => item.id === a)?.response).toMatchObject({ reflection: 'Результат А', completed })
    expect(tasks.some(item => item.id === b)).toBe(false)
    expect(tasks.find(item => item.id !== a)?.title).toBe('Нове завдання')
  })
  it('keeps a concurrently saved draft when the response writer holds the row lock', async () => {
    let locked!: () => void, release!: () => void
    const lockReady = new Promise<void>(resolve => { locked = resolve })
    const proceed = new Promise<void>(resolve => { release = resolve })
    const writer = prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "MicroTask" WHERE "id" = ${b} FOR UPDATE`
      locked(); await proceed
      await tx.microTaskResponse.create({ data: { microTaskId: b, userId, reflection: 'Паралельна чернетка' } })
    }, { timeout: 15000 })
    await lockReady
    const generation = generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })
    await vi.waitFor(() => expect(ai.generate).toHaveBeenCalled(), { timeout: 5000 })
    release(); await writer; await generation
    expect(await prisma.microTaskResponse.findUnique({ where: { microTaskId: b } })).toMatchObject({ reflection: 'Паралельна чернетка' })
  })
  it('rolls back deletion when inserting a replacement fails', async () => {
    await createResponse({ microTaskId: a, userId, reflection: 'Не втратити' })
    ai.generate.mockResolvedValue({ tasks: [{ title: 'bad\u0000text', insight: 'Причина', steps: ['Крок'], durationDays: 1 }], raw: '' })
    await expect(generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })).rejects.toThrow()
    const tasks = await prisma.microTask.findMany({ where: { userId }, include: { response: true } })
    expect(tasks.map(item => item.id).sort()).toEqual([a, b].sort())
    expect(tasks.find(item => item.id === a)?.response?.reflection).toBe('Не втратити')
  })
  it('does not replace the first result a second time for concurrent requests', async () => {
    await createResponse({ microTaskId: a, userId, reflection: 'Збережено' })
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    ai.generate.mockImplementation(async () => { await gate; return { tasks: [{ title: 'Нове завдання', insight: 'Причина', steps: ['Крок'], durationDays: 1 }], raw: '' } })
    const first = generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })
    const second = generateMicroTasksFromEntry(userId, entryId, { replaceExisting: true })
    await vi.waitFor(() => expect(ai.generate).toHaveBeenCalledTimes(2), { timeout: 5000 })
    release(); await Promise.all([first, second])
    const tasks = await prisma.microTask.findMany({ where: { userId }, include: { response: true } })
    expect(tasks).toHaveLength(2)
    expect(tasks.find(item => item.id === a)?.response?.reflection).toBe('Збережено')
    expect(tasks.filter(item => item.title === 'Нове завдання')).toHaveLength(1)
  })
})
