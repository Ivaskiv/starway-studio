import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationJob } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ records: [] as any[], sent: new Set<string>(), enabled: true, access: true, telegram: vi.fn(), inApp: vi.fn(), replace: vi.fn(), crossChannelMarked: [] as string[] }))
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
vi.mock('@/modules/user-state/crossChannelState.service.js', () => ({ canSendCrossChannelNotification: vi.fn(async (_user, key) => !state.sent.has(key)), markCrossChannelNotificationSent: vi.fn(async (_user, key, channel) => { state.sent.add(key); state.crossChannelMarked.push(`${channel}`) }) }))
vi.mock('@/modules/subscriptions/payments/business/types.js', () => ({ FOCUS_DOJIM_TIMER_IDS: [] }))
vi.mock('@/core/state-machine/flowTimingFoundation.js', () => ({ resolveFlowTimerContext: vi.fn(() => ({})), shouldSkipFlowTimerDelivery: vi.fn(), buildFlowTimerAnalytics: vi.fn() }))
vi.mock('@/core/runtime/idempotency.js', () => ({ buildRuntimeTelemetry: vi.fn(), claimRuntimeJobReplay: vi.fn() }))

vi.mock('@/services/notifications/delivery/TelegramReminderReplacer.js', () => ({ replacePreviousTelegramReminders: state.replace }))

import { NotificationServiceQueue } from '@/services/notifications/NotificationService.queue.js'
import { NotificationEvent } from '@/services/notifications/NotificationEvent.js'

const deliveryUser = { id: 'user', firstName: 'Олена', role: 'USER', activeRole: 'USER', telegramLinks: [], telegramChatId: '123' }

class TestQueue extends NotificationServiceQueue {
  protected isEventEnabledByPreferences() { return state.enabled }
  protected async shouldSuppressMentorNotification() { return !state.access }
  protected async buildMessage() { return { title: 'Нагадування', body: 'Текст' } }
  async createNotification(input: any) {
    const row = { ...input, id: `notification-${state.records.length + 1}` }
    state.records.push(row)
    return row
  }
}

function job(event: NotificationEvent, day = '2026-01-10'): NotificationJob {
  const now = new Date()
  return { id: 'job', type: 'AI_REMINDER', status: 'PROCESSING', attempts: 0, lastError: null, runAt: now, createdAt: now, updatedAt: now,
    payload: { event, userId: 'user', payload: { idempotencyKey: `${event}:user:1:${day}`, dailyDeliveryKey: `${event}:${day}` } },
  } as NotificationJob
}

/** Telegram mock that behaves like the renderer: reports one receipt per message it sends. */
function deliversMessages(...messageIds: Array<string | null>) {
  return async (_user: unknown, _message: unknown, options?: { onDelivered?: (receipt: { messageId: string | null }) => Promise<void> | void }) => {
    for (const messageId of messageIds) await options?.onDelivered?.({ messageId })
    return true
  }
}

const telegramRecords = () => state.records.filter(row => row.channel === 'TELEGRAM')

beforeEach(() => {
  state.records = []
  state.sent.clear()
  state.crossChannelMarked = []
  state.enabled = true
  state.access = true
  state.telegram.mockReset()
  state.inApp.mockReset().mockResolvedValue(true)
  state.replace.mockReset().mockResolvedValue({ processed: 0, failed: 0 })
})

describe.each([NotificationEvent.DAILY_MORNING_DUE, NotificationEvent.DAILY_EVENING_DUE])('%s replaces the previous reminder', event => {
  it('stores the Telegram message id and then replaces earlier reminders', async () => {
    state.telegram.mockImplementation(deliversMessages('901'))

    await new TestQueue().processJob(job(event))

    const [record] = telegramRecords()
    expect(record.status).toBe('SENT')
    expect(record.data.telegramMessageIds).toEqual(['901'])
    expect(state.telegram).toHaveBeenCalledTimes(1)
    expect(state.telegram.mock.calls[0]?.[2]).toEqual({ onDelivered: expect.any(Function) })
    expect(state.replace).toHaveBeenCalledTimes(1)
    expect(state.replace).toHaveBeenCalledWith({ user: expect.objectContaining({ id: 'user' }), currentNotificationId: record.id })
  })

  it('replaces only after the new reminder is delivered and recorded', async () => {
    const order: string[] = []
    state.telegram.mockImplementation(async (...args: Parameters<ReturnType<typeof deliversMessages>>) => {
      order.push('send')
      return deliversMessages('901')(...args)
    })
    state.replace.mockImplementation(async () => { order.push('replace'); return { processed: 1, failed: 0 } })
    const queue = new TestQueue()
    const create = queue.createNotification.bind(queue)
    queue.createNotification = async (input: any) => { if (input.channel === 'TELEGRAM') order.push('record'); return create(input) }

    await queue.processJob(job(event))

    expect(order).toEqual(['send', 'record', 'replace'])
  })

  it('keeps every message id when the reminder is delivered in several messages', async () => {
    state.telegram.mockImplementation(deliversMessages('901', '902'))
    await new TestQueue().processJob(job(event))
    expect(telegramRecords()[0]?.data.telegramMessageIds).toEqual(['901', '902'])
  })

  it('does not store an id Telegram did not report', async () => {
    state.telegram.mockImplementation(deliversMessages(null))
    await new TestQueue().processJob(job(event))
    expect(telegramRecords()[0]?.data).not.toHaveProperty('telegramMessageIds')
    expect(state.replace).toHaveBeenCalledTimes(1)
  })

  it('leaves earlier reminders alone when delivery fails', async () => {
    state.telegram.mockResolvedValue(false)

    await expect(new TestQueue().processJob(job(event))).rejects.toThrow('notification_delivery_failed')

    expect(telegramRecords()[0]?.status).toBe('FAILED')
    expect(telegramRecords()[0]?.data).not.toHaveProperty('telegramMessageIds')
    expect(state.replace).not.toHaveBeenCalled()
  })

  it('replaces once when a failed delivery is retried', async () => {
    state.telegram.mockResolvedValueOnce(false).mockImplementationOnce(deliversMessages('903'))
    const queue = new TestQueue()

    await expect(queue.processJob(job(event))).rejects.toThrow('notification_delivery_failed')
    await expect(queue.processJob(job(event))).resolves.toBeUndefined()

    expect(state.replace).toHaveBeenCalledTimes(1)
    expect(telegramRecords().find(row => row.status === 'SENT')?.data.telegramMessageIds).toEqual(['903'])
  })

  it('does not resend or replace when the same job is delivered again', async () => {
    state.telegram.mockImplementation(deliversMessages('901'))
    const queue = new TestQueue()

    await queue.processJob(job(event))
    await queue.processJob(job(event))

    expect(state.telegram).toHaveBeenCalledTimes(1)
    expect(state.replace).toHaveBeenCalledTimes(1)
  })

  it('still completes the job when replacing throws unexpectedly', async () => {
    state.telegram.mockImplementation(deliversMessages('901'))
    state.replace.mockRejectedValue(new Error('unexpected'))

    await expect(new TestQueue().processJob(job(event))).resolves.toBeUndefined()

    expect(telegramRecords()[0]?.status).toBe('SENT')
    expect(state.crossChannelMarked).toContain('telegram')
  })

  it('does nothing for a user who turned the reminder off', async () => {
    state.enabled = false
    await new TestQueue().processJob(job(event))
    expect(state.telegram).not.toHaveBeenCalled()
    expect(state.replace).not.toHaveBeenCalled()
  })
})

describe('reminders outside the daily family', () => {
  it('are sent exactly as before and never replace anything', async () => {
    state.telegram.mockResolvedValue(true)

    await new TestQueue().processJob(job(NotificationEvent.SUBSCRIPTION_EXPIRING))

    expect(state.telegram).toHaveBeenCalledTimes(1)
    expect(state.telegram.mock.calls[0]).toHaveLength(2)
    expect(telegramRecords()[0]?.data).not.toHaveProperty('telegramMessageIds')
    expect(state.replace).not.toHaveBeenCalled()
  })
})
