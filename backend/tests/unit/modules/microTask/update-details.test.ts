import { beforeEach, expect, it, vi } from 'vitest'
const db = vi.hoisted(() => ({ updateMany: vi.fn(), findFirst: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { microTask: db } }))
vi.mock('@/modules/gamification/service.js', () => ({ applyRewardInTransaction: vi.fn() }))
vi.mock('@/modules/gamification/triggers.js', () => ({ onXpGained: vi.fn() }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: {} }))
import { updateMicroTaskDetails } from '@/modules/microTask/actions.ts'
beforeEach(() => vi.clearAllMocks())
it('updates only the owner’s unfinished task without changing status or written results', async () => {
  db.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
  expect(await updateMicroTaskDetails('task', 'owner', 'Нова назва', 'Опис')).toBe(true)
  expect(db.updateMany).toHaveBeenCalledWith({ where: { id: 'task', userId: 'owner', status: { in: ['active', 'manual'] }, isCompleted: false }, data: { title: 'Нова назва', description: 'Опис' } })
  expect(await updateMicroTaskDetails('task', 'other', 'Чужа', null)).toBe(false)
})

it.each([
  ['2027-03-29T20:59:59.999Z', 2],
  ['2027-04-03T20:59:59.999Z', 7],
])('uses Kyiv calendar dates from task creation to %s', async (deadline, days) => {
  db.findFirst.mockResolvedValue({ createdAt: new Date('2027-03-27T23:30:00Z'), aiContext: JSON.stringify({ progressPercent: 20 }) })
  db.updateMany.mockResolvedValue({ count: 1 })
  expect(await updateMicroTaskDetails('task', 'owner', 'Назва', null, new Date(deadline))).toBe(true)
  expect(db.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ title: 'Назва', description: null, dueAt: new Date(deadline), daysToComplete: days, aiContext: JSON.stringify({ progressPercent: 20, userSetDueAt: true }) }) }))
})
