import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ recover: vi.fn(), process: vi.fn(), approved: vi.fn(), lock: vi.fn(), signature: vi.fn(), failed: vi.fn(), track: vi.fn(), query: vi.fn(), execute: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { $queryRaw: mocks.query, $executeRaw: mocks.execute } }))
vi.mock('@/core/runtime/idempotency.js', () => ({ buildRuntimeTelemetry: () => ({ runtime_stage: 'payment' }), withRuntimeAdvisoryLock: mocks.lock }))
vi.mock('@/core/state-machine/securityFoundation.js', () => ({ buildRequestFingerprint: () => 'fingerprint' }))
vi.mock('@/lib/telegram.js', () => ({ coachBot: {}, sendOpsTelegramMessage: vi.fn() }))
vi.mock('@/modules/events/contentAttribution.service.js', () => ({ getContentAttributionEventPayload: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: mocks.track }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/callback/targets.js', () => ({ resolveWebhookPaymentTarget: () => ({ scope: 'ecosystem', productId: 'focus' }) }))
vi.mock('@/modules/subscriptions/payments/callback/processing.js', () => ({ processPaymentWebhook: mocks.process }))
vi.mock('@/modules/subscriptions/payments/wayforpay/signature.js', () => ({ verifySignature: mocks.signature }))
vi.mock('@/modules/subscriptions/payments/wayforpay/checkout.js', () => ({ markCheckoutSessionProcessing: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/modules/subscriptions/payments/callback/failure.js', () => ({ handleFailedPayment: mocks.failed }))
vi.mock('@/modules/subscriptions/payments/callback/focus-onboarding.js', () => ({ extractUserIdFromOrderRef: vi.fn(), sendFocusPaymentOnboardingIfNeeded: vi.fn(), enqueueFocusFirstLeadForPayment: mocks.recover }))
vi.mock('@/modules/subscriptions/payments/callback/success.js', () => ({ handleApprovedPayment: mocks.approved }))
vi.mock('@/modules/subscriptions/payments/callback/post-payment.js', () => ({ schedulePostPaymentAnalysis: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/coach-alert.js', () => ({ alertCoachAboutPaymentIssue: vi.fn() }))

import { wayForPayCallback } from '@/modules/subscriptions/payments/callback/handler.js'

describe('verified FOCUS callback recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.query.mockResolvedValue([{ orderReference: 'focus-order' }])
    mocks.execute.mockResolvedValue(1)
    mocks.signature.mockReturnValue(true)
    mocks.failed.mockResolvedValue(false)
    mocks.recover.mockResolvedValue(undefined)
    mocks.track.mockResolvedValue(undefined)
    mocks.lock.mockImplementation(async (_input, action) => ({ acquired: true, value: await action() }))
    mocks.process.mockResolvedValue({ duplicate: false, scope: 'ecosystem', productId: 'focus', payRef: 'focus-order', amount: 780, result: { status: 'failed', reason: 'CHECKOUT_SESSION_INACTIVE' } })
  })

  it('recovers before rejecting a replay with a completed checkout, without reprocessing payment', async () => {
    const response = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
    await wayForPayCallback({ headers: {}, body: { order_reference: 'focus-order', amount: '780', currency: 'UAH', transaction_status: 'Approved', merchant_signature: 'signature' } } as never, response as never)
    expect(mocks.query).toHaveBeenCalled()
    expect(mocks.query.mock.invocationCallOrder[0]).toBeLessThan(mocks.process.mock.invocationCallOrder[0])
    expect(mocks.recover).toHaveBeenCalledWith('focus-order')
    expect(mocks.recover.mock.invocationCallOrder[0]).toBeLessThan(mocks.process.mock.invocationCallOrder[0])
    expect(mocks.approved).not.toHaveBeenCalled()
    expect(response.status).toHaveBeenCalledWith(200)
  })

  it('does not recover an invalidly signed callback', async () => {
    mocks.signature.mockReturnValue(false)
    const response = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
    await wayForPayCallback({ headers: {}, body: { order_reference: 'focus-order', amount: '780', currency: 'UAH', transaction_status: 'Approved', merchant_signature: 'bad' } } as never, response as never)
    expect(mocks.recover).not.toHaveBeenCalled()
    expect(mocks.query).not.toHaveBeenCalled()
    expect(mocks.process).not.toHaveBeenCalled()
    expect(response.status).toHaveBeenCalledWith(400)
  })

  it('records captured funds before an entitlement processing exception', async () => {
    mocks.process.mockRejectedValueOnce(new Error('entitlement failure'))
    const response = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
    await wayForPayCallback({ headers: {}, body: { order_reference: 'focus-order', amount: '780', currency: 'UAH', transaction_status: 'Approved', merchant_signature: 'signature' } } as never, response as never)
    expect(mocks.query).toHaveBeenCalledTimes(1)
    expect(mocks.execute).not.toHaveBeenCalled()
    expect(response.status).toHaveBeenCalledWith(500)
  })

  it('records repeated and concurrent callbacks through the same unique order identity', async () => {
    const request = { headers: {}, body: { order_reference: 'focus-order', amount: '780', currency: 'UAH', transaction_status: 'Approved', merchant_signature: 'signature' } }
    const response = () => ({ status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() })
    await Promise.all([wayForPayCallback(request as never, response() as never), wayForPayCallback(request as never, response() as never)])
    expect(mocks.query).toHaveBeenCalledTimes(2)
    expect(String(mocks.query.mock.calls[0][0])).toContain('ON CONFLICT')
    expect(mocks.query.mock.calls[0]).toContain('focus-order')
  })
})
