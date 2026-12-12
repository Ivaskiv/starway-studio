import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ payload: null as Record<string, unknown> | null, refresh: vi.fn(), sign: vi.fn(() => 'recomputed-signature') }))
vi.mock('@/db/client.js', () => ({ prisma: { checkoutSession: { findUnique: vi.fn(async () => null) } } }))
vi.mock('@/modules/subscriptions/payments/wayforpay/checkout.js', () => ({
  getCheckoutSession: vi.fn(async () => state.payload ? Buffer.from(JSON.stringify(state.payload)).toString('base64url') : null),
  refreshCheckoutSessionPayload: state.refresh,
}))
vi.mock('@/modules/subscriptions/payments/wayforpay/service.js', () => ({
  buildPaymentRequest: vi.fn(), generatePaymentSignature: vi.fn(() => 'refreshed-signature'),
  generatePaymentSignatureFromPayload: state.sign,
}))

import { renderWayForPayCheckoutPageHandler } from '@/modules/subscriptions/api/checkout.js'

describe('persisted Focus upgrade checkout reopening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.payload = { operation: 'FOCUS_TO_AI_UPGRADE', merchantAccount: 'merchant', merchantDomainName: 'example.test',
      clientAccountId: 'user-1', orderReference: 'signed-reference', orderDate: 123, amount: 1120, currency: 'UAH',
      productName: ['ABSystem AI'], productCount: [1], productPrice: [1120], merchantSignature: 'original-signature' }
  })

  it('opens the real POST form twice without changing its persisted signed payment contract', async () => {
    const send = vi.fn()
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnValue({ send }) }
    const req = { params: { token: 'persisted-token' }, query: {} }
    await renderWayForPayCheckoutPageHandler(req as never, res as never)
    await renderWayForPayCheckoutPageHandler(req as never, res as never)
    expect(state.refresh).not.toHaveBeenCalled()
    expect(state.sign).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledTimes(2)
    for (const [html] of send.mock.calls) {
      expect(html).toContain('action="https://secure.wayforpay.com/pay"')
      expect(html).toContain('name="orderReference" value="signed-reference"')
      expect(html).toContain('name="merchantSignature" value="original-signature"')
      expect(html).toContain('name="amount" value="1120"')
      expect(html).not.toContain('name="operation"')
    }
    expect(state.payload?.operation).toBe('FOCUS_TO_AI_UPGRADE')
  })

  it('does not trust promotional metadata from an unpersisted query fallback', async () => {
    const fallback = Buffer.from(JSON.stringify(state.payload)).toString('base64url')
    state.payload = null
    const send = vi.fn()
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnValue({ send }) }
    await renderWayForPayCheckoutPageHandler({ params: {}, query: { payload: fallback } } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(410)
    expect(state.sign).not.toHaveBeenCalled()
    expect(send.mock.calls[0][0]).not.toContain('<form')
  })
})
