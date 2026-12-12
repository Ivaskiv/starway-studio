import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ tasks: vi.fn(), entries: vi.fn(), update: vi.fn(), create: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { microTask: { findMany: db.tasks, updateMany: db.update, create: db.create }, dailyEntry: { findMany: db.entries } } }))
vi.mock('@/lib/cache/index.js', () => ({ cacheDel: vi.fn() }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: {} }))
vi.mock('@/modules/microTask/ai.js', () => ({ buildFallbackTasks: vi.fn(), generateTasksWithAi: vi.fn() }))
import { createMicroTask, listMicroTasksForUser } from '@/modules/microTask/repository.js'

const task = (id: string, status: string, generatedFromEntryId: string | null) => ({
  id, userId: 'user-1', title: id, description: null, why: null, steps: null, stepsCompleted: null,
  sphere: null, priority: 'medium', xpReward: 20, daysToComplete: 1, status, isCompleted: status === 'done',
  createdAt: new Date('2026-11-26T00:00:00Z'), updatedAt: new Date('2026-11-26T00:00:00Z'),
  dueAt: new Date('2000-11-27T12:00:00Z'), completedAt: null, generatedFromEntryId, aiContext: null,
})

describe('calendar task read', () => {
  beforeEach(() => vi.clearAllMocks())
  it('returns history and linked entry dates scoped to the user without expiration writes', async () => {
    db.tasks.mockResolvedValue([task('ai', 'active', 'entry-1'), task('done', 'done', null), task('skipped', 'skipped', null)])
    db.entries.mockResolvedValue([{ id: 'entry-1', date: new Date('2026-11-26T00:00:00Z') }])
    const result = await listMicroTasksForUser('user-1', 'all', { readOnly: true, includeActivityDate: true })
    expect(db.tasks).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1' } }))
    expect(db.entries).toHaveBeenCalledWith({ where: { userId: 'user-1', id: { in: ['entry-1'] } }, select: { id: true, date: true } })
    expect(db.update).not.toHaveBeenCalled()
    expect(result.find(row => row.id === 'ai')?.activityDate).toBe('2026-11-26')
    expect(result.find(row => row.id === 'ai')?.status).toBe('expired')
    expect(result.find(row => row.id === 'done')?.status).toBe('COMPLETED')
    expect(result.find(row => row.id === 'skipped')?.status).toBe('skipped')
  })
})


describe('original deadline at task creation', () => {
  beforeEach(() => vi.clearAllMocks())
  it('persists the initial deadline without inventing one for undated tasks', async () => {
    const dueDate = new Date('2026-11-26T20:00:00Z')
    await createMicroTask({ userId: 'user-1', title: 'with deadline', dueDate })
    expect(db.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ dueAt: dueDate, originalDueAt: dueDate }) }))
    await createMicroTask({ userId: 'user-1', title: 'without deadline' })
    const data = db.create.mock.calls[1][0].data
    expect(data.dueAt).toBeUndefined()
    expect(data.originalDueAt).toBeUndefined()
  })
})
