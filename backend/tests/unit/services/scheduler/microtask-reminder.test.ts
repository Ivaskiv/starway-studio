import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ tasks: vi.fn(), send: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { microTask: { findMany: mocks.tasks } } }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: { sendMicroTaskReminder: mocks.send } }))
vi.mock('@/services/notifications/mentorLifecycle.js', () => ({ resolvePausedMentorContext: vi.fn().mockResolvedValue(null) }))
vi.mock('@/services/scheduler/common.js', async original => ({
  ...await original<object>(),
  ensureNotificationPreferenceTableAvailability: vi.fn().mockResolvedValue(true),
  hasMentorNotificationAccess: vi.fn().mockResolvedValue(true),
}))

import { isCriticalNotificationTemplate } from '@/services/notifications/domain/notificationPolicy.ts'
import { microTaskReminderCron } from '@/services/scheduler/operations.ts'

const task = (title: string, patch: object = {}) => ({
  userId: 'user', title, isCompleted: false, stepsCompleted: [false],
  user: { notificationPreference: { telegramEnabled: true, aiRemindersEnabled: true, timezone: 'Europe/Kyiv' } }, ...patch,
})
// The real job fires at minute 6 of every hour.
const at = (utc: string) => vi.setSystemTime(new Date(`2027-01-04T${utc}:00Z`))

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks() })
afterEach(() => vi.useRealTimers())

it('sends one reminder at 14:06 for the first open task', async () => {
  mocks.tasks.mockResolvedValue([task('Перша'), task('Друга')])
  at('12:06')
  await microTaskReminderCron()
  expect(mocks.send.mock.calls).toEqual([['user', 'Перша']])
})

it('stays quiet late in the evening and once something is started or done', async () => {
  mocks.tasks.mockResolvedValue([task('Перша')])
  at('20:06')
  await microTaskReminderCron()
  at('12:06')
  mocks.tasks.mockResolvedValue([task('Перша'), task('Друга', { stepsCompleted: [true] })])
  await microTaskReminderCron()
  mocks.tasks.mockResolvedValue([task('Перша', { isCompleted: true }), task('Друга')])
  await microTaskReminderCron()
  expect(mocks.send).not.toHaveBeenCalled()
})

it('midday and evening reminders are not swallowed by the daily limit used up by the morning messages', () => {
  expect(isCriticalNotificationTemplate('microtask_nudge_2027-01-04')).toBe(true)
  expect(isCriticalNotificationTemplate('daily-cycle:user:2027-01-04:DAILY_EVENING_DUE')).toBe(true)
  expect(isCriticalNotificationTemplate('microtasks_2027-01-04')).toBe(false)
})
