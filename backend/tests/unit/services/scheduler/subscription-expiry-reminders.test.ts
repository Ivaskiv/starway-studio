import { afterEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ preferences: [] as any[], subscriptions: [] as any[], products: [] as any[], jobs: new Map<string, any>() }))
vi.mock('../../../../src/db/client.js', () => ({ prisma: {
  notificationPreference: { findMany: vi.fn(async () => state.preferences) },
  subscription: { findMany: vi.fn(async () => state.subscriptions) },
  productSubscription: { findMany: vi.fn(async () => state.products) },
  user: { findMany: vi.fn(async () => []) },
} }))
vi.mock('../../../../src/services/scheduler/common.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/services/scheduler/common.js')>(),
  ensureNotificationPreferenceTableAvailability: vi.fn(async () => true),
  hasMentorNotificationAccess: vi.fn(async (userId: string) => userId !== 'denied'),
}))
vi.mock('../../../../src/lib/telegram.js', () => ({ sendOpsTelegramMessage: vi.fn() }))
vi.mock('../../../../src/modules/subscriptions/payments/business/service.js', () => ({
  resolveEcosystemPaymentTarget: vi.fn((amount: number) => ({ productId: amount === 1900 ? 'absystem_ai' : 'focus', planId: 'plan' })),
  buildEcosystemPaymentCheckoutUrl: vi.fn(async () => 'https://example.test/checkout'),
}))
vi.mock('../../../../src/services/notifications/NotificationService.js', () => ({ notificationService: {} }))
vi.mock('../../../../src/services/notifications/services/NotificationJobService.js', () => ({ notificationJobService: {
  enqueueOnce: vi.fn(async (_type, envelope, _runAt, key) => { if (!state.jobs.has(key)) state.jobs.set(key, envelope); return {} }),
} }))
vi.mock('../../../../src/lib/telegram/messageFormatter.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../src/lib/telegram/messageFormatter.js')>(),
  sendTelegramMessage: vi.fn(),
}))

import { subscriptionExpiringCron } from '../../../../src/services/scheduler/operations.js'
import { scheduleBillingExpiryWarning } from '../../../../src/services/scheduler/billing.js'
import { scheduleSubscriptionExpiryReminders } from '../../../../src/services/scheduler/lifecycle-reminders.js'
import { dedupeNotificationFeed, resolveCrossChannelNotificationKey } from '../../../../src/services/notifications/domain/notificationPolicy.js'
import { NotificationEvent } from '../../../../src/services/notifications/NotificationEvent.js'
import { getMinutesInTimezone, subscriptionExpiryIdempotencyKey } from '../../../../src/services/scheduler/common.js'
import { sendTelegramMessage } from '../../../../src/lib/telegram/messageFormatter.js'
import { buildNotificationMessage } from '../../../../src/services/notifications/NotificationService.message.js'
import { buildEcosystemPaymentCheckoutUrl } from '../../../../src/modules/subscriptions/payments/business/service.js'
import { AB_TEST_LIFECYCLE_REMINDERS } from '../../../../src/products/ab-system/content/abTest.followups.js'

const now = new Date('2026-01-10T08:01:00Z')
function subscription(id: string, days: number, product = 'focus', enabled = true) {
  return { id, userId: 'user', amount: product === 'focus' ? 780 : 1900, expiresAt: new Date(now.getTime() + days * 86_400_000 - 1000), product: { code: product }, user: { notificationPreference: { telegramEnabled: enabled, subscriptionEnabled: enabled, timezone: 'Europe/Kyiv' } } }
}

describe('subscription expiry boundaries', () => {
  it('finds exactly one quarter-hour tick at local 10:00 including DST and fractional offsets', () => {
    for (const [date, zone] of [['2026-01-10', 'Europe/Kyiv'], ['2026-07-10', 'Europe/Kyiv'], ['2026-01-10', 'Asia/Kathmandu']]) {
      const start = new Date(`${date}T00:00:00Z`).getTime()
      const ticks = Array.from({ length: 96 }, (_, i) => new Date(start + i * 15 * 60_000))
      const due = ticks.filter(tick => { const m = getMinutesInTimezone(tick, zone); return m >= 600 && m < 615 })
      expect(due).toHaveLength(1)
    }
  })

  it('queues one job per user and window and respects preferences and supported copy', async () => {
    const rows = [subscription('a', 3), subscription('b', 3, 'absystem_ai'), subscription('off', 3, 'focus', false), subscription('seven', 7), subscription('one', 1)]
    const db = { productSubscription: { findMany: vi.fn(async () => rows) } }
    const jobs = new Map<string, any>()
    const enqueueOnce = vi.fn(async (_type, envelope, _runAt, key) => {
      if (!jobs.has(key)) jobs.set(key, envelope)
      return {} as any
    })
    const deps = { db: db as any, now, skipAvailabilityCheck: true, enqueueOnce }
    await Promise.all([scheduleBillingExpiryWarning(deps), scheduleBillingExpiryWarning(deps)])
    await scheduleBillingExpiryWarning(deps)
    expect(jobs.size).toBe(2)
    const values = [...jobs.values()]
    expect(values.map(v => v.payload.productSubscriptionId)).toEqual(['a', 'one'])
    expect(values[1].payload).toMatchObject({ daysLeft: 1, renewal_url: 'https://example.test/checkout' })
    expect(values[0].payload).toMatchObject({ daysLeft: 3, renewal_url: 'https://example.test/checkout' })
    expect(resolveCrossChannelNotificationKey(NotificationEvent.SUBSCRIPTION_EXPIRING, {})).toBe(NotificationEvent.SUBSCRIPTION_EXPIRING)
  })

  it('only queues at the local tick and never selects a checkout for another product', async () => {
    const kyiv = subscription('kyiv', 3)
    const kathmandu = subscription('kathmandu', 3)
    kathmandu.user.notificationPreference.timezone = 'Asia/Kathmandu'
    const wrongTarget = subscription('wrong-target', 3, 'absystem_ai')
    wrongTarget.amount = 780
    const db = { productSubscription: { findMany: vi.fn(async () => [kyiv, kathmandu, wrongTarget]) } }
    const enqueueOnce = vi.fn(async () => ({} as any))
    await scheduleBillingExpiryWarning({ db: db as any, now, skipAvailabilityCheck: true, enqueueOnce })
    expect(enqueueOnce).toHaveBeenCalledTimes(2)
    expect(enqueueOnce.mock.calls[0]?.[1]).toMatchObject({ payload: { productSubscriptionId: 'kyiv', renewal_url: 'https://example.test/checkout' } })
    expect(enqueueOnce.mock.calls[1]?.[1].payload).toMatchObject({ productSubscriptionId: 'wrong-target', payment_url: null })
  })

  it.each([0, 780])('does not lose an absystem reminder with unavailable or mismatched target (%s)', async amount => {
    vi.useFakeTimers(); vi.setSystemTime(now)
    state.preferences.push({ userId: 'user', timezone: 'Europe/Kyiv' })
    state.subscriptions.push({ userId: 'user', currentPeriodEnd: new Date(now.getTime() + 2.5 * 86_400_000), trialEndsAt: null })
    const item = subscription('product', 3, 'absystem_ai'); item.amount = amount; state.products.push(item)
    const { prisma } = await import('../../../../src/db/client.js')
    await subscriptionExpiringCron()
    await scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
    expect(state.jobs.size).toBe(1)
    const job = state.jobs.get('SUBSCRIPTION_EXPIRING:user:3:2026-01-10')
    expect(job.payload.payment_url).toBeNull()
    const message = await buildNotificationMessage(job.event, { firstName: 'V3' } as any, job.payload)
    expect(message.body).not.toMatch(/V3|TODO|🤖|AI|ШІ/)
    expect(message.ctaActions?.[0]?.url).toContain('startapp=subscription')
  })

  it('keeps different users distinct and shares the key for renewals in the same window and day', async () => {
    const first = subscription('first', 3)
    const second = subscription('second', 3)
    second.userId = 'another-user'
    let rows = [first, second]
    const db = { productSubscription: { findMany: vi.fn(async () => rows) } }
    const jobs = new Map<string, unknown>()
    const enqueueOnce = vi.fn(async (_type, envelope, _runAt, key) => {
      if (!jobs.has(key)) jobs.set(key, envelope)
      return {} as any
    })
    const deps = { db: db as any, now, skipAvailabilityCheck: true, enqueueOnce }

    await Promise.all([scheduleBillingExpiryWarning(deps), scheduleBillingExpiryWarning(deps)])
    expect(jobs.size).toBe(2)

    const renewed = subscription('first', 3)
    renewed.expiresAt = new Date(first.expiresAt.getTime() + 1000)
    rows = [renewed]
    await scheduleBillingExpiryWarning(deps)
    await scheduleBillingExpiryWarning(deps)
    expect(jobs.size).toBe(2)
    expect([...jobs.keys()]).toContain('SUBSCRIPTION_EXPIRING:user:3:2026-01-10')
  })

  afterEach(() => { vi.useRealTimers(); state.preferences.length = 0; state.subscriptions.length = 0; state.products.length = 0; state.jobs.clear() })

  it('prefers billing with payment URL, falls back to Subscription, and deduplicates retries', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    state.preferences.push(...['user', 'other'].map(userId => ({ userId, timezone: 'Europe/Kyiv' })))
    state.subscriptions.push(...['user', 'other'].map(userId => ({ userId, currentPeriodEnd: new Date(now.getTime() + 2.5 * 86_400_000), trialEndsAt: null })))
    state.products.push(subscription('a', 3))
    const { prisma } = await import('../../../../src/db/client.js')
    await subscriptionExpiringCron()
    await scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
    await subscriptionExpiringCron()
    await scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
    expect(state.jobs.size).toBe(2)
    expect(state.jobs.get('SUBSCRIPTION_EXPIRING:user:3:2026-01-10').payload.payment_url).toBe('https://example.test/checkout')
    expect(state.jobs.get('SUBSCRIPTION_EXPIRING:other:3:2026-01-10').payload).toMatchObject({ daysLeft: 3 })
  })

  it.each([[1, 'billing-first'], [1, 'subscription-first'], [3, 'billing-first'], [3, 'subscription-first']] as const)(
    'keeps one sender for %s days with %s and retries', async (days, order) => {
      vi.useFakeTimers(); vi.setSystemTime(now)
      state.preferences.push(...['user', 'other'].map(userId => ({ userId, timezone: 'Europe/Kyiv' })))
      state.subscriptions.push(...['user', 'other'].map(userId => ({ userId, currentPeriodEnd: new Date(now.getTime() + (days - 0.5) * 86_400_000), trialEndsAt: null })))
      state.products.push(subscription('matching', days))
      const { prisma } = await import('../../../../src/db/client.js')
      const billing = () => scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
      for (let retry = 0; retry < 2; retry++) {
        if (order === 'billing-first') { await billing(); await subscriptionExpiringCron() }
        else { await subscriptionExpiringCron(); await billing() }
      }
      expect(state.jobs.size).toBe(2)
      expect(state.jobs.get(`SUBSCRIPTION_EXPIRING:user:${days}:2026-01-10`).payload.payment_url).toBe('https://example.test/checkout')
      expect(state.jobs.has(`SUBSCRIPTION_EXPIRING:other:${days}:2026-01-10`)).toBe(true)
    },
  )

  it('prefers a valid product target and keeps a reminder when checkout creation fails', async () => {
    const invalid = subscription('invalid', 3, 'absystem_ai'); invalid.amount = 780
    const valid = subscription('valid', 3)
    const db = { productSubscription: { findMany: vi.fn(async () => [invalid, valid]) } }
    const jobs = new Map<string, any>()
    const enqueueOnce = vi.fn(async (_type, envelope, _runAt, key) => { if (!jobs.has(key)) jobs.set(key, envelope); return {} as any })
    await scheduleBillingExpiryWarning({ db: db as any, now, skipAvailabilityCheck: true, enqueueOnce })
    expect([...jobs.values()][0].payload).toMatchObject({ productSubscriptionId: 'valid', payment_url: 'https://example.test/checkout' })
    jobs.clear()
    vi.mocked(buildEcosystemPaymentCheckoutUrl).mockRejectedValueOnce(new Error('checkout unavailable'))
    await scheduleBillingExpiryWarning({ db: db as any, now, skipAvailabilityCheck: true, enqueueOnce })
    expect([...jobs.values()][0].payload).toMatchObject({ productSubscriptionId: 'valid', payment_url: null })
  })

  it('queues both windows across both paths, preserves access and renders each job with the right CTA', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    state.preferences.push(...['user', 'other', 'denied'].map(userId => ({ userId, timezone: 'Europe/Kyiv' })))
    state.subscriptions.push(...['user', 'other', 'denied'].map(userId => ({ userId, currentPeriodEnd: new Date(now.getTime() + 0.5 * 86_400_000), trialEndsAt: null })))
    state.products.push(subscription('one', 1))
    const { prisma } = await import('../../../../src/db/client.js')
    await subscriptionExpiringCron()
    await scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
    await subscriptionExpiringCron()
    await scheduleBillingExpiryWarning({ db: prisma, now, skipAvailabilityCheck: true })
    expect(state.jobs.size).toBe(2)
    expect(state.jobs.has('SUBSCRIPTION_EXPIRING:denied:1:2026-01-10')).toBe(false)
    const billing = state.jobs.get('SUBSCRIPTION_EXPIRING:user:1:2026-01-10')
    const fallback = state.jobs.get('SUBSCRIPTION_EXPIRING:other:1:2026-01-10')
    expect(billing.payload).toMatchObject({ daysLeft: 1, payment_url: 'https://example.test/checkout' })
    expect(fallback.payload).toMatchObject({ daysLeft: 1 })
    const user = { firstName: 'Олена' } as any
    for (const job of [billing, fallback]) {
      const message = await buildNotificationMessage(job.event, user, job.payload)
      expect(message.body).toBe('До завершення підписки залишився один день.')
      expect(message.telegramHtml).not.toContain('3 дні')
      if (job === billing) expect(message.ctaActions?.[0]?.url).toBe('https://example.test/checkout')
      else expect(message.ctaActions?.[0]?.url).toContain('startapp=subscription')
    }
    state.products.length = 0
    state.subscriptions[1].currentPeriodEnd = new Date(now.getTime() + 2.5 * 86_400_000)
    await subscriptionExpiringCron()
    const three = state.jobs.get('SUBSCRIPTION_EXPIRING:other:3:2026-01-10')
    expect(state.jobs.size).toBe(3)
    expect(three.payload.daysLeft).toBe(3)
    expect((await buildNotificationMessage(three.event, user, three.payload)).body).toContain('3 дні')
  })

  it('separates users, windows and local dates in the business key', () => {
    const key = (user: string, days: number, date = now) => subscriptionExpiryIdempotencyKey(user, days, date, 'Europe/Kyiv')
    expect(new Set([key('user', 3), key('user', 1), key('other', 3), key('user', 3, new Date('2026-01-11T08:01:00Z'))]).size).toBe(4)
    expect(key('user', 3, new Date('2026-01-09T22:30:00Z'))).toBe('SUBSCRIPTION_EXPIRING:user:3:2026-01-10')
  })

  it('does not deliver incomplete direct templates', async () => {
    await scheduleSubscriptionExpiryReminders({} as any)
    expect(sendTelegramMessage).not.toHaveBeenCalled()
  })

  it('never sends through the legacy direct path even when its templates become complete', async () => {
    const copies = AB_TEST_LIFECYCLE_REMINDERS as any
    const keys = ['SUBSCRIPTION_EXPIRING_7D', 'SUBSCRIPTION_EXPIRING_3D', 'SUBSCRIPTION_EXPIRING_1D']
    const previous = keys.map(key => copies[key])
    try {
      for (const key of keys) copies[key] = { title: 'Підписка', body: 'Термін підписки завершується.', cta: 'Відкрити' }
      state.products.push({ ...subscription('legacy', 3), user: { id: 'user', telegramChatId: '123', expertId: null } })
      await scheduleSubscriptionExpiryReminders({} as any)
      expect(sendTelegramMessage).not.toHaveBeenCalled()
    } finally { keys.forEach((key, index) => { copies[key] = previous[index] }) }
  })

  it('uses the business key for fallback subscription deliveries too', () => {
    const first = 'SUBSCRIPTION_EXPIRING:user:1:2026-01-10'
    const third = 'SUBSCRIPTION_EXPIRING:user:3:2026-01-10'
    expect(resolveCrossChannelNotificationKey(NotificationEvent.SUBSCRIPTION_EXPIRING, { idempotencyKey: first })).toBe(first)
    expect(resolveCrossChannelNotificationKey(NotificationEvent.SUBSCRIPTION_EXPIRING, { idempotencyKey: third })).toBe(third)
    const row = (idempotencyKey: string) => ({ data: { event: NotificationEvent.SUBSCRIPTION_EXPIRING, idempotencyKey }, createdAt: now, type: 'SUBSCRIPTION', templateKey: null }) as any
    expect(dedupeNotificationFeed([row(first), row(first), row(third)])).toHaveLength(2)
  })
})
