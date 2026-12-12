import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ payment: vi.fn(), first: vi.fn(), subscription: vi.fn(), enqueue: vi.fn(), available: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  paymentLog: { findUnique: mocks.payment, findFirst: mocks.first },
  productSubscription: { findFirst: mocks.subscription },
} }))
vi.mock('@/lib/telegram.js', () => ({ bot: {} }))
vi.mock('@/services/notifications/services/NotificationJobService.js', () => ({
  notificationJobService: { enqueueOnce: mocks.enqueue, isQueueAvailable: mocks.available },
}))

import { enqueueFocusFirstLeadForPayment, resolveFocusFirstLeadAt } from '@/modules/subscriptions/payments/callback/focus-onboarding.js'

describe('FOCUS first lead', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.payment.mockResolvedValue({ userId: 'user-1', status: 'SUCCESS', processedAt: new Date('2026-03-23T10:00:00Z'), metadata: { productId: 'focus' } })
    mocks.first.mockResolvedValue({ id: 'first-payment', processedAt: new Date('2026-03-23T10:00:00Z') })
    mocks.subscription.mockResolvedValue({ id: 'focus-subscription' })
    mocks.available.mockResolvedValue(true)
    mocks.enqueue.mockResolvedValue({ id: 'job-1' })
  })

  it.each([
    ['2026-03-23T20:30:00Z', '2026-03-31T07:00:00.000Z'],
    ['2026-03-24T12:00:00Z', '2026-04-07T07:00:00.000Z'],
    ['2026-10-25T09:00:00Z', '2026-11-03T08:00:00.000Z'],
    ['2026-10-26T22:30:00Z', '2026-11-10T08:00:00.000Z'],
  ])('calculates Kyiv calendar cycles across DST for %s', (activation, expected) => {
    expect(resolveFocusFirstLeadAt(new Date(activation)).toISOString()).toBe(expected)
  })

  it('uses the first payment and subscription as a stable durable identity on replay or renewal', async () => {
    await Promise.all([enqueueFocusFirstLeadForPayment('focus-initial'), enqueueFocusFirstLeadForPayment('focus-renewal')])
    expect(mocks.enqueue).toHaveBeenCalledTimes(2)
    for (const [, envelope, runAt, key] of mocks.enqueue.mock.calls) {
      expect(key).toBe('focus-to-ai-first-lead:first-payment')
      expect(runAt.toISOString()).toBe('2026-03-31T07:00:00.000Z')
      expect(envelope).toMatchObject({ event: 'FOCUS_TO_AI_FIRST_LEAD', userId: 'user-1', payload: {
        first_focus_payment_id: 'first-payment', focus_subscription_id: 'focus-subscription', idempotencyKey: key,
      } })
    }
  })

  it('does not schedule an unconfirmed or unrelated payment', async () => {
    mocks.payment.mockResolvedValueOnce({ userId: 'user-1', status: 'PENDING', processedAt: null, metadata: { productId: 'focus' } })
    mocks.payment.mockResolvedValueOnce({ userId: 'user-1', status: 'SUCCESS', processedAt: new Date(), metadata: { productId: 'stankey' } })
    await enqueueFocusFirstLeadForPayment('pending')
    await enqueueFocusFirstLeadForPayment('stankey')
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('recovers a successful legacy focus reference without product metadata', async () => {
    mocks.payment.mockResolvedValueOnce({ userId: 'user-1', status: 'SUCCESS', processedAt: new Date('2026-03-23T10:00:00Z'), metadata: {} })
    await enqueueFocusFirstLeadForPayment('focus_legacy')
    expect(mocks.enqueue).toHaveBeenCalledOnce()
  })
})
