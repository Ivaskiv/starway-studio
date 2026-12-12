import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ build: vi.fn(), user: vi.fn(async () => ({ email: null })) }))
vi.mock('@/db/client.js', () => ({ prisma: { user: { findUnique: state.user } } }))
vi.mock('@/lib/telegram.js', () => ({ coachBot: {} }))
vi.mock('@/products/ab-system/telegram/markers.js', () => ({ markAbTestPaymentSuccess: vi.fn() }))
vi.mock('@/products/absystem/config/welcomeTest.payment.js', () => ({ markWelcomeTestPaymentPending: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/business/service.js', () => ({
  buildEcosystemPaymentCheckoutSession: state.build,
  resolveEcosystemPaymentPlan: vi.fn(() => ({ amount: 1120 })),
}))
vi.mock('@/modules/subscriptions/payments/wayforpay/checkout.js', () => ({ createWayForPayCheckout: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/wayforpay/service.js', () => ({ readWayForPayCredentials: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/callback/notifications.js', () => ({ resendFocusAccessTelegramMessage: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/coach-alert.js', () => ({ alertCoachAboutPaymentIssue: vi.fn(), findRelevantFocusCheckoutSession: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/focus-access.js', () => ({ getConfiguredFocusProduct: vi.fn(), hasActiveFocusSubscription: vi.fn() }))

import { initiateSubscriptionPaymentHandler } from '@/modules/subscriptions/api/payment.js'

describe('authenticated Focus upgrade entry', () => {
  beforeEach(() => { vi.clearAllMocks(); state.build.mockResolvedValue({ checkoutUrl: 'https://example.invalid/checkout', orderReference: 'server-reference' }) })
  it('rejects unauthenticated requests', async () => {
    const json = vi.fn(), status = vi.fn().mockReturnValue({ json })
    await initiateSubscriptionPaymentHandler({ body: {} } as never, { status } as never)
    expect(status).toHaveBeenCalledWith(401)
    expect(state.build).not.toHaveBeenCalled()
  })
  it('uses authenticated identity, catalog price and server operation, ignoring client metadata', async () => {
    const json = vi.fn(), status = vi.fn().mockReturnValue({ json })
    await initiateSubscriptionPaymentHandler({ user: { id: 'user-1' }, body: { productId: 'absystem_ai', planCode: '1month_upgrade', operation: 'AI_RENEWAL', amount: 1 } } as never, { json, status } as never)
    expect(state.build).toHaveBeenCalledWith('absystem_ai', '1month_upgrade', 'user-1', expect.objectContaining({ focusAiUpgrade: true }))
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ amount: 1120, currency: 'UAH', orderReference: 'server-reference' }))
  })
})
