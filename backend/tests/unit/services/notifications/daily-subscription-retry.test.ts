import { beforeEach, expect, it, vi } from 'vitest'
import type { NotificationJob } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ records: [] as any[], sent: new Set<string>(), enabled: true, access: true, telegram: vi.fn(), inApp: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  notification: { findFirst: vi.fn(async ({ where }: any) => state.records.find(row => row.userId === where.userId && row.channel === where.channel && row.templateKey === where.templateKey && (!where.status || row.status === where.status)) ?? null), count: vi.fn(async () => 0) },
  user: { findUnique: vi.fn() }, event: { findFirst: vi.fn() },
} }))
vi.mock('@/modules/zoom/commerce/zoom.commerce-request.service.js', () => ({ getCommerceCheckoutUrl: vi.fn(), hasPaidIndividualParticipation: vi.fn(), isLegacyIndividualSession: vi.fn() }))
vi.mock('@/modules/zoom/commerce/zoom.commerce-telegram.js', () => ({ deliverIndividualPaymentReminder: vi.fn() }))
vi.mock('@/modules/zoom/notifications/zoom.reminders.content.js', () => ({ resolveReminderCtaText: vi.fn(), resolveReminderCtaUrl: vi.fn(), resolveReminderMessageBody: vi.fn() }))
vi.mock('@/services/scheduler/zoom.js', () => ({ deliverOwnerlessGroupReport: vi.fn(), deliverUnfinishedGroupReport: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/callback/focus-onboarding.js', () => ({ deliverFocusPaymentOnboardingJob: vi.fn(), isFocusPaymentOnboardingJobPayload: vi.fn(() => false), resolveFirstConfirmedFocusPayment: vi.fn(), resolveFocusFirstLeadAt: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn(async () => null) }))
vi.mock('@/services/notifications/NotificationService.telegram.js', () => ({ loadDeliveryUser: vi.fn(async () => ({ id: 'user', firstName: 'Олена', role: 'USER', activeRole: 'USER', telegramLinks: [], telegramChatId: '123' })) }))
vi.mock('@/services/notifications/NotificationService.base.js', () => ({ NotificationServiceBase: class {} }))
vi.mock('@/services/notifications/NotificationService.js', () => ({ notificationService: {} }))
vi.mock('@/services/notifications/services/NotificationJobService.js', () => ({ notificationJobService: {} }))
vi.mock('@/services/notifications/delivery/NotificationDeliveryLayer.js', () => ({ notificationDeliveryLayer: { sendTelegram: state.telegram, sendInApp: state.inApp } }))
vi.mock('@/services/notifications/repositories/NotificationPreferenceRepository.js', () => ({ notificationPreferenceRepository: { ensureForUser: vi.fn(async () => ({ telegramEnabled: true })) } }))
vi.mock('@/modules/flow-control/service.js', () => ({ isNotificationAllowedForUser: vi.fn(async () => true) }))
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ canSendCrossChannelNotification: vi.fn(async (_user, key) => !state.sent.has(key)), markCrossChannelNotificationSent: vi.fn(async (_user, key) => { state.sent.add(key) }) }))
vi.mock('@/modules/subscriptions/payments/business/types.js', () => ({ FOCUS_DOJIM_TIMER_IDS: [] }))
vi.mock('@/core/state-machine/flowTimingFoundation.js', () => ({ resolveFlowTimerContext: vi.fn(() => ({})), shouldSkipFlowTimerDelivery: vi.fn(), buildFlowTimerAnalytics: vi.fn() }))
vi.mock('@/core/runtime/idempotency.js', () => ({ buildRuntimeTelemetry: vi.fn(), claimRuntimeJobReplay: vi.fn() }))

import { NotificationServiceQueue } from '@/services/notifications/NotificationService.queue.js'
import { NotificationEvent } from '@/services/notifications/NotificationEvent.js'

class TestQueue extends NotificationServiceQueue {
  protected isEventEnabledByPreferences() { return state.enabled }
  protected async shouldSuppressMentorNotification() { return !state.access }
  protected async buildMessage() { return { title: 'Нагадування', body: 'Текст' } }
  async createNotification(input: any) { state.records.push(input); return input }
}
function job(event: NotificationEvent): NotificationJob {
  const now = new Date()
  return { id: 'job', type: 'AI_REMINDER', status: 'PROCESSING', attempts: 0, lastError: null, runAt: now, createdAt: now, updatedAt: now,
    payload: { event, userId: 'user', payload: { idempotencyKey: `${event}:user:1:2026-01-10`, dailyDeliveryKey: `${event}:2026-01-10` } },
  } as NotificationJob
}
beforeEach(() => { state.records = []; state.sent.clear(); state.enabled = true; state.access = true; state.telegram.mockReset(); state.inApp.mockReset().mockResolvedValue(true) })
it.each([NotificationEvent.DAILY_MORNING_DUE, NotificationEvent.DAILY_EVENING_DUE, NotificationEvent.SUBSCRIPTION_EXPIRING])('retries failed Telegram delivery for %s without duplicate in-app delivery', async event => {
  state.telegram.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const queue = new TestQueue()
  await expect(queue.processJob(job(event))).rejects.toThrow('notification_delivery_failed')
  await expect(queue.processJob(job(event))).resolves.toBeUndefined()
  expect(state.telegram).toHaveBeenCalledTimes(2)
  expect(state.inApp).toHaveBeenCalledTimes(1)
  expect(state.records.filter(row => row.channel === 'TELEGRAM' && row.status === 'SENT')).toHaveLength(1)
})
it.each(['preference', 'access'])('does not deliver a queued daily reminder after %s is revoked', async reason => {
  if (reason === 'preference') state.enabled = false
  else state.access = false
  await new TestQueue().processJob(job(NotificationEvent.DAILY_MORNING_DUE))
  expect(state.telegram).not.toHaveBeenCalled()
  expect(state.inApp).not.toHaveBeenCalled()
})
