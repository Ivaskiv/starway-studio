import { beforeEach, describe, expect, it, vi } from 'vitest'

const checkout = vi.hoisted(() => vi.fn((userId: string) => `https://checkout.invalid/${userId}`))
vi.mock('@/modules/subscriptions/payments/business/checkout.js', () => ({
  buildAbsystemAiUpgradeCheckoutUrl: checkout,
}))

import { schedulePostZoomBridge, scheduleUpgradeOffer } from '@/modules/subscriptions/payments/business/lifecycle.js'

describe('upgrade lifecycle checkout creation', () => {
  beforeEach(() => checkout.mockClear())

  it.each([
    { productKey: 'OTHER', zoomCount: 1, bridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 0, bridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 3, bridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 1, bridgeSentAt: '2026-01-01' },
  ])('does not create a checkout for an unscheduled soft offer %#', (input) => {
    expect(schedulePostZoomBridge('user-1', { ...input, lifecycle: 'focus_active' }))
      .toMatchObject({ scheduled: false, paymentUrl: '' })
    expect(checkout).not.toHaveBeenCalled()
  })

  it.each([
    { productKey: 'OTHER', zoomCount: 4, bridgeSentAt: '2026-01-01', hardBridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 3, bridgeSentAt: '2026-01-01', hardBridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 4, bridgeSentAt: null, hardBridgeSentAt: null },
    { productKey: 'FOCUS', zoomCount: 4, bridgeSentAt: '2026-01-01', hardBridgeSentAt: '2026-01-02' },
  ])('does not create a checkout for an unscheduled hard offer %#', (input) => {
    expect(scheduleUpgradeOffer('user-1', { ...input, lifecycle: 'focus_active' }))
      .toMatchObject({ scheduled: false, paymentUrl: '' })
    expect(checkout).not.toHaveBeenCalled()
  })

  it('creates the existing checkout for scheduled soft and hard offers', () => {
    const soft = schedulePostZoomBridge('user-1', { productKey: 'FOCUS', zoomCount: 1, lifecycle: 'focus_active' })
    const hard = scheduleUpgradeOffer('user-1', { productKey: 'FOCUS', zoomCount: 4, lifecycle: 'focus_active', bridgeSentAt: '2026-01-01' })
    expect(soft).toMatchObject({ scheduled: true, paymentUrl: 'https://checkout.invalid/user-1', delayMs: 86400000 })
    expect(hard).toMatchObject({ scheduled: true, paymentUrl: 'https://checkout.invalid/user-1', delayMs: 0 })
    expect(checkout).toHaveBeenCalledTimes(2)
    expect(checkout).toHaveBeenNthCalledWith(1, 'user-1')
    expect(checkout).toHaveBeenNthCalledWith(2, 'user-1')
  })
})
