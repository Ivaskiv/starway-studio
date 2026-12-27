import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationJob } from '@starway/db/prisma-client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const mockZoomSessionFindUnique = vi.fn()
const mockUserFindUnique = vi.fn()
const mockNotificationFindFirst = vi.fn()
const mockNotificationCount = vi.fn()
const mockEventFindFirst = vi.fn()
const mockProductSubscriptionFindFirst = vi.fn()
const mockPaymentLogFindFirst = vi.fn()
const mockPaymentLogFindUnique = vi.fn()
const mockEnqueueOnce = vi.fn()
const mockLoadDeliveryUser = vi.fn()
const mockSendTelegram = vi.fn()
const mockSendInApp = vi.fn()
const mockCreateNotification = vi.fn()
const mockSendFocusDojim = vi.fn()
const mockDeliverCommerceReminder = vi.fn()
const mockHasActiveFocusSubscription = vi.fn()

vi.mock('../../../../src/db/client.ts', () => ({
  prisma: {
    zoomSession: {
      findUnique: (...args: unknown[]) => mockZoomSessionFindUnique(...args),
    },
    user: {
      findUnique: (...args: unknown[]) => mockUserFindUnique(...args),
    },
    notification: {
      findFirst: (...args: unknown[]) => mockNotificationFindFirst(...args),
      count: (...args: unknown[]) => mockNotificationCount(...args),
    },
    event: {
      findFirst: (...args: unknown[]) => mockEventFindFirst(...args),
    },
    productSubscription: {
      findFirst: (...args: unknown[]) => mockProductSubscriptionFindFirst(...args),
    },
    paymentLog: {
      findFirst: (...args: unknown[]) => mockPaymentLogFindFirst(...args),
      findUnique: (...args: unknown[]) => mockPaymentLogFindUnique(...args),
    },
  },
}))

vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-request.service.js', () => ({
  getCommerceCheckoutUrl: vi.fn(),
  hasPaidIndividualParticipation: vi.fn(),
  isLegacyIndividualSession: vi.fn(() => false),
}))

vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-telegram.js', () => ({
  deliverIndividualPaymentReminder: (...args: unknown[]) => mockDeliverCommerceReminder(...args),
}))

vi.mock('../../../../src/services/notifications/NotificationService.foundation.js', () => ({
  asNumber: (value: unknown) => typeof value === 'number' ? value : null,
  asString: (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null,
  DAILY_LIMIT: 2,
  endOfDay: () => new Date('2026-10-09T00:00:00.000Z'),
  isJsonObject: (value: unknown) => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
  startOfDay: () => new Date('2026-10-08T00:00:00.000Z'),
  toJsonObject: (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value : {},
  toPersistedJobPayload: (value: unknown) => value,
}))

vi.mock('../../../../src/services/notifications/NotificationService.telegram.js', () => ({
  loadDeliveryUser: (...args: unknown[]) => mockLoadDeliveryUser(...args),
}))

vi.mock('../../../../src/services/notifications/NotificationService.base.js', () => ({
  NotificationServiceBase: class {},
}))

vi.mock('../../../../src/services/notifications/NotificationService.js', () => ({
  notificationService: {},
}))

vi.mock('../../../../src/services/notifications/services/NotificationJobService.js', () => ({
  notificationJobService: { isQueueAvailable: vi.fn().mockResolvedValue(true), enqueueOnce: (...args: unknown[]) => mockEnqueueOnce(...args) },
}))

vi.mock('../../../../src/modules/events/service.js', () => ({
  trackEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../../../src/services/notifications/delivery/NotificationDeliveryLayer.js', () => ({
  notificationDeliveryLayer: {
    sendTelegram: (...args: unknown[]) => mockSendTelegram(...args),
    sendInApp: (...args: unknown[]) => mockSendInApp(...args),
  },
}))

vi.mock('../../../../src/services/notifications/domain/notificationPolicy.js', () => ({
  buildNotificationData: vi.fn(() => ({})),
  getNotificationDuplicateWindowStart: vi.fn(() => new Date('2026-10-08T00:00:00.000Z')),
  isCriticalNotificationTemplate: vi.fn(() => true),
  resolveNotificationTemplateKey: vi.fn((_event: unknown, payload: Record<string, unknown>) => String(payload.flow_timer_id ?? 'ai-reminder')),
  resolveNotificationType: vi.fn(() => 'AI_REMINDER'),
  resolveCrossChannelNotificationKey: vi.fn((event: string) => event),
}))

vi.mock('../../../../src/services/notifications/repositories/NotificationPreferenceRepository.js', () => ({
  notificationPreferenceRepository: {
    ensureForUser: vi.fn().mockResolvedValue({ telegramEnabled: true }),
  },
}))

vi.mock('../../../../src/modules/subscriptions/payments/focus-access.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasActiveFocusSubscription: (...args: unknown[]) => mockHasActiveFocusSubscription(...args),
}))

vi.mock('../../../../src/modules/flow-control/service.js', () => ({
  isNotificationAllowedForUser: vi.fn().mockResolvedValue(true),
}))

vi.mock('../../../../src/modules/user-state/crossChannelState.service.js', () => ({
  canSendCrossChannelNotification: vi.fn().mockResolvedValue(true),
  markCrossChannelNotificationSent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../../../../src/modules/telegram-mentor/handlers/start.js', () => ({
  resolveUserState: vi.fn().mockResolvedValue('S4_FOCUS_INVITE'),
}))

vi.mock('../../../../src/core/state-machine/flowTimingFoundation.js', () => ({
  buildFlowTimerAnalytics: vi.fn(() => ({})),
  resolveFlowTimerContext: vi.fn(({ timer_id, payload }: { timer_id?: string | null; payload?: Record<string, unknown> }) => ({
    timer: (timer_id ?? payload?.flow_timer_id) ? { id: timer_id ?? payload?.flow_timer_id } : null,
  })),
  shouldSkipFlowTimerDelivery: vi.fn(() => ({ ok: true })),
}))

import { NotificationServiceQueue } from '../../../../src/services/notifications/NotificationService.queue.ts'
import { enqueueFocusFirstLeadForPayment } from '../../../../src/modules/subscriptions/payments/callback/focus-onboarding.ts'

class TestNotificationQueue extends NotificationServiceQueue {
  protected isEventEnabledByPreferences() {
    return true
  }

  protected async buildMessage() {
    return { title: 'Тест', body: 'Тестове повідомлення' }
  }

  protected async shouldSuppressMentorNotification() {
    return false
  }

  async createNotification(input: unknown) {
    mockCreateNotification(input)
    return input as never
  }

  protected async sendFocusDojimTelegramSequence(input: unknown) {
    mockSendFocusDojim(input)
    return true
  }
}

function dueReminderJob(windowId: 'ZOOM_REMINDER_2H' | 'ZOOM_REMINDER_5M'): NotificationJob {
  const now = new Date('2026-10-08T10:00:00.000Z')
  return {
    id: `job-${windowId}`,
    type: 'AI_REMINDER',
    payload: {
      event: 'AB_TEST_FOLLOWUP',
      userId: 'test-user',
      payload: {
        flow_timer_id: windowId,
        sessionId: 'test-session',
        scheduledAt: '2026-10-08T12:00:00.000Z',
      },
    },
    runAt: now,
    status: 'PROCESSING',
    attempts: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  } as NotificationJob
}

function dueBackgroundJob(payload: Record<string, unknown>): NotificationJob {
  const now = new Date('2026-10-08T10:00:00.000Z')
  return {
    id: 'background-job',
    type: 'AI_REMINDER',
    payload: {
      event: 'AB_TEST_FOLLOWUP',
      userId: 'test-user',
      payload,
    },
    runAt: now,
    status: 'PROCESSING',
    attempts: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  } as NotificationJob
}

function dueFocusToAiFirstLeadJob(payload: Record<string, unknown> = {}): NotificationJob {
  const now = new Date('2026-09-29T07:00:00.000Z')
  return {
    id: 'focus-to-ai-first-lead',
    type: 'AI_REMINDER',
    payload: {
      event: 'FOCUS_TO_AI_FIRST_LEAD',
      userId: 'test-user',
      payload: {
        acquisition_context: 'focus_weekly_lifecycle',
        first_focus_activation_at: '2026-09-21T08:00:00.000Z',
        first_focus_payment_id: 'first-payment',
        focus_subscription_id: 'focus-subscription',
        ...payload,
      },
    },
    runAt: now,
    status: 'PROCESSING',
    attempts: 0,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  } as NotificationJob
}

describe('NotificationServiceQueue Zoom reminder delivery guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUserFindUnique.mockResolvedValue({
      id: 'test-user',
      firstName: 'Vira',
      email: null,
      telegramChatId: '777',
      telegramUserId: null,
      telegramLinks: [],
      focusPaid: false,
      telegramEnabled: true,
      deletedAt: null,
      role: 'USER',
      activeRole: 'USER',
    })
    mockLoadDeliveryUser.mockResolvedValue({
      id: 'test-user',
      firstName: 'Vira',
      email: null,
      telegramChatId: '777',
      telegramUserId: null,
      telegramLinks: [],
    })
    mockNotificationFindFirst.mockResolvedValue(null)
    mockNotificationCount.mockResolvedValue(0)
    mockEventFindFirst.mockResolvedValue(null)
    mockPaymentLogFindFirst.mockResolvedValue({ id: 'first-payment', processedAt: new Date('2026-09-21T08:00:00.000Z') })
    mockProductSubscriptionFindFirst.mockResolvedValueOnce({ id: 'focus-subscription' }).mockResolvedValueOnce(null)
    mockSendTelegram.mockResolvedValue(true)
    mockSendInApp.mockResolvedValue(true)
    mockSendFocusDojim.mockResolvedValue(true)
    mockHasActiveFocusSubscription.mockResolvedValue(false)
    mockDeliverCommerceReminder.mockResolvedValue('sent')
  })

  it.each([
    ['CANCELLED', 'ZOOM_REMINDER_2H'],
    ['COMPLETED', 'ZOOM_REMINDER_5M'],
  ] as const)('skips a queued %s session reminder before Telegram delivery', async (status, windowId) => {
    mockZoomSessionFindUnique.mockResolvedValue({ id: 'test-session', status })
    const queue = new TestNotificationQueue()

    await expect(queue.processJob(dueReminderJob(windowId))).resolves.toBeUndefined()

    expect(mockZoomSessionFindUnique).toHaveBeenCalledWith({ where: { id: 'test-session' } })
  })

  it.each([
    ['link added', 'ZOOM_REMINDER_5M', '', 'https://zoom.us/j/123', true],
    ['link removed', 'ZOOM_REMINDER_5M', 'https://zoom.us/j/old', '', false],
    ['link absent', 'ZOOM_REMINDER_5M', '', '  ', false],
    ['2h with link', 'ZOOM_REMINDER_2H', '', 'https://zoom.us/j/123', false],
  ] as const)('refreshes %s reminder from the current session', async (_label, windowId, oldLink, currentLink, direct) => {
    mockZoomSessionFindUnique.mockResolvedValue({
      id: 'test-session', status: 'SCHEDULED', type: 'GROUP', topic: 'Актуальна тема',
      scheduledAt: new Date('2099-10-08T12:00:00.000Z'), requests: { type: 'group_practice', zoomLink: currentLink },
    })
    const job = dueReminderJob(windowId)
    const queued = (job.payload as any).payload
    Object.assign(queued, { message_body: 'Застарілий текст', cta_text: 'Стара кнопка', cta_url: oldLink })
    const queue = new TestNotificationQueue()
    const build = vi.spyOn(queue as any, 'buildMessage')

    await queue.processJob(job)

    const delivered = build.mock.calls[0][2] as Record<string, string>
    expect(delivered.message_body).toContain('Актуальна тема')
    expect(delivered.cta_text).toBe(direct ? 'ПРИЄДНАТИСЯ ДО ZOOM' : 'ДЕТАЛІ СЕСІЇ')
    if (direct) {
      expect(delivered.cta_url).toBe(currentLink)
      expect(delivered.message_body).toContain('Переходь у Zoom')
    } else {
      expect(delivered.cta_url).toContain('/miniapp/zoom-calendar?')
      expect(delivered.cta_url).toContain('sessionId=test-session')
      expect(delivered.message_body).toContain(windowId === 'ZOOM_REMINDER_2H' ? 'вже доступне' : 'ще не додано')
    }
  })

  it('preserves the queued payment reminder content and CTA', async () => {
    mockZoomSessionFindUnique.mockResolvedValue({
      id: 'test-session', status: 'SCHEDULED', type: 'GROUP', topic: 'Тема',
      scheduledAt: new Date('2099-10-08T12:00:00.000Z'), requests: { zoomLink: 'https://zoom.us/j/123' },
    })
    const job = dueReminderJob('ZOOM_REMINDER_5M')
    Object.assign((job.payload as any).payload, {
      individual_payment_request_id: 'payment-1', message_body: 'Оплата', cta_text: 'ОПЛАТИТИ',
      payment_url: 'https://example.com/pay', cta_url: 'https://example.com/details',
    })
    const queue = new TestNotificationQueue()
    const build = vi.spyOn(queue as any, 'buildMessage')

    await queue.processJob(job)

    expect(build.mock.calls[0][2]).toEqual(expect.objectContaining({
      message_body: 'Оплата', cta_text: 'ОПЛАТИТИ', payment_url: 'https://example.com/pay',
      cta_url: 'https://example.com/details',
    }))
  })

  it('routes a due AI reminder through the shared Telegram delivery layer', async () => {
    const queue = new TestNotificationQueue()

    await queue.processJob(dueBackgroundJob({ flow_timer_id: 'PAYMENT_REMINDER_24H' }))

    expect(mockSendTelegram).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'test-user', telegramChatId: '777' }),
      { title: 'Тест', body: 'Тестове повідомлення' },
    )
    expect(mockCreateNotification).toHaveBeenCalled()
  })

  it('delivers the first Focus-to-AI lead only with an active Focus entitlement and no paid AI entitlement', async () => {
    const queue = new TestNotificationQueue()

    await queue.processJob(dueFocusToAiFirstLeadJob())

    expect(mockProductSubscriptionFindFirst).toHaveBeenCalledTimes(2)
    expect(mockProductSubscriptionFindFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: expect.objectContaining({ id: 'focus-subscription', userId: 'test-user' }),
    }))
    expect(mockSendTelegram).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'test-user', telegramChatId: '777' }),
      { title: 'Тест', body: 'Тестове повідомлення' },
    )
    expect(mockEventFindFirst).not.toHaveBeenCalled()
  })

  it('simulates confirmed payment → canonical enqueue → guarded delivery using the existing owners', async () => {
    mockPaymentLogFindUnique.mockResolvedValue({
      userId: 'test-user', status: 'SUCCESS', processedAt: new Date('2026-09-21T08:00:00.000Z'), metadata: { productId: 'focus' },
    })
    mockProductSubscriptionFindFirst.mockReset()
    mockProductSubscriptionFindFirst.mockResolvedValueOnce({ id: 'focus-subscription' })
      .mockResolvedValueOnce({ id: 'focus-subscription' }).mockResolvedValueOnce(null)
    await enqueueFocusFirstLeadForPayment('focus-confirmed')
    const [, envelope, runAt] = mockEnqueueOnce.mock.calls[0]
    const job = { ...dueFocusToAiFirstLeadJob(), payload: envelope, runAt } as NotificationJob
    await new TestNotificationQueue().processJob(job)
    expect(mockSendTelegram).toHaveBeenCalledTimes(1)
    expect(mockCreateNotification).toHaveBeenCalled()
  })

  it.each([
    ['expired Focus', [null]],
    ['already-paid ABSystem AI', [{ id: 'focus-subscription' }, { id: 'ai-subscription' }]],
  ])('fails closed for %s at delivery time', async (_label, subscriptions) => {
    mockProductSubscriptionFindFirst.mockReset()
    for (const subscription of subscriptions) {
      mockProductSubscriptionFindFirst.mockResolvedValueOnce(subscription)
    }
    const queue = new TestNotificationQueue()

    await queue.processJob(dueFocusToAiFirstLeadJob())

    expect(mockSendTelegram).not.toHaveBeenCalled()
    expect(mockCreateNotification).not.toHaveBeenCalled()
  })

  it.each([
    ['missing recipient', { telegramChatId: null, telegramUserId: null, telegramLinks: [] }, {}],
    ['invalid recipient', { telegramChatId: 'not-a-chat-id', telegramUserId: null, telegramLinks: [] }, {}],
    ['invalid lifecycle context', {}, { acquisition_context: 'zoom_attendance' }],
    ['wrong payment identity', {}, { first_focus_payment_id: 'another-payment' }],
    ['wrong activation timestamp', {}, { first_focus_activation_at: '2026-09-22T08:00:00.000Z' }],
    ['mixed Zoom event', {}, { flow_timer_id: 'ZOOM_REMINDER_2H' }],
  ])('fails closed for %s', async (_label, user, payload) => {
    mockLoadDeliveryUser.mockResolvedValueOnce({
      id: 'test-user',
      firstName: 'Vira',
      email: null,
      telegramChatId: '777',
      telegramUserId: null,
      telegramLinks: [],
      ...user,
    })
    const queue = new TestNotificationQueue()

    await queue.processJob(dueFocusToAiFirstLeadJob(payload))

    expect(mockSendTelegram).not.toHaveBeenCalled()
    expect(mockCreateNotification).not.toHaveBeenCalled()
  })

  it.each([
    ['deleted user', { deletedAt: new Date() }],
    ['disabled Telegram', { telegramEnabled: false }],
    ['coach role', { role: 'COACH', activeRole: 'COACH' }],
  ])('fails closed for %s before delivery', async (_label, overrides) => {
    mockUserFindUnique.mockResolvedValueOnce({
      id: 'test-user', deletedAt: null, telegramEnabled: true, role: 'USER', activeRole: 'USER', ...overrides,
    })
    await new TestNotificationQueue().processJob(dueFocusToAiFirstLeadJob())
    expect(mockSendTelegram).not.toHaveBeenCalled()
  })

  it('does not deliver before the canonical Tuesday', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-29T06:59:00.000Z'))
    try {
      await new TestNotificationQueue().processJob(dueFocusToAiFirstLeadJob())
      expect(mockSendTelegram).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('routes a due DOJIM job through the canonical renderer-based DOJIM sender', async () => {
    const queue = new TestNotificationQueue()

    await queue.processJob(dueBackgroundJob({ flow_timer_id: 'RESULT_DOJIM_24H' }))

    expect(mockSendFocusDojim).toHaveBeenCalledWith(expect.objectContaining({
      flowTimerId: 'RESULT_DOJIM_24H',
      user: expect.objectContaining({ id: 'test-user', telegramChatId: '777' }),
    }))
    expect(mockSendTelegram).not.toHaveBeenCalled()
  })

  it('sends a Focus dojim after Focus expired even though the legacy focusPaid flag is still true', async () => {
    mockUserFindUnique.mockResolvedValue({ id: 'test-user', focusPaid: true, telegramEnabled: true })
    mockHasActiveFocusSubscription.mockResolvedValue(false)

    await new TestNotificationQueue().processJob(dueBackgroundJob({ flow_timer_id: 'RESULT_DOJIM_24H' }))

    expect(mockHasActiveFocusSubscription).toHaveBeenCalledWith('test-user')
    expect(mockSendFocusDojim).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['active canonical Focus access', true, true],
    ['an unknown entitlement', null, true],
    ['disabled Telegram', false, false],
  ])('skips a Focus dojim for %s', async (_label, activeFocus, telegramEnabled) => {
    mockUserFindUnique.mockResolvedValue({ id: 'test-user', focusPaid: false, telegramEnabled })
    if (activeFocus === null) mockHasActiveFocusSubscription.mockRejectedValue(new Error('lookup failed'))
    else mockHasActiveFocusSubscription.mockResolvedValue(activeFocus)

    await new TestNotificationQueue().processJob(dueBackgroundJob({ flow_timer_id: 'RESULT_DOJIM_24H' }))

    expect(mockSendFocusDojim).not.toHaveBeenCalled()
    expect(mockSendTelegram).not.toHaveBeenCalled()
  })

  it('dispatches PAYMENT_REMINDER_10M only through the commerce revalidation owner', async () => {
    const queue = new TestNotificationQueue()

    await queue.processJob(dueBackgroundJob({
      zoomCommerceEvent: 'PAYMENT_REMINDER_10M',
      zoomCommerceRequestId: 'commerce-request-1',
      paymentDeadline: '2026-10-08T10:30:00.000Z',
    }))

    expect(mockDeliverCommerceReminder).toHaveBeenCalledWith({
      requestId: 'commerce-request-1', expectedDeadline: '2026-10-08T10:30:00.000Z',
    })
    expect(mockSendTelegram).not.toHaveBeenCalled()
  })

  it('lets a commerce reminder delivery failure reach the worker retry policy', async () => {
    mockDeliverCommerceReminder.mockRejectedValueOnce(new Error('telegram unavailable'))
    const queue = new TestNotificationQueue()

    await expect(queue.processJob(dueBackgroundJob({
      zoomCommerceEvent: 'PAYMENT_REMINDER_10M',
      zoomCommerceRequestId: 'commerce-request-1',
      paymentDeadline: '2026-10-08T10:30:00.000Z',
    }))).rejects.toThrow('telegram unavailable')
  })

  it('keeps fixed background paths free of raw user-facing Telegram sends', () => {
    const fixedPaths = [
      'backend/src/services/notifications/NotificationService.queue.ts',
      'backend/src/services/notifications/worker.ts',
      'backend/src/modules/zoom/notifications/zoom.reminders.service.ts',
    ]

    for (const path of fixedPaths) {
      const source = readFileSync(resolve(process.cwd(), path), 'utf8')
      expect(source).not.toMatch(/(?:bot\.telegram|telegram)\.sendMessage\s*\(/)
      expect(source).not.toMatch(/ctx\.reply\s*\(/)
    }
  })
})
