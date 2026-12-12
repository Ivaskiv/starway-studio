import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/db/client.js', () => ({ prisma: {} }))
import { canUpgradeFocusToAi } from '@/modules/subscriptions/payments/business/checkout.js'

describe('canonical Focus to AI upgrade eligibility', () => {
  const db = {
    productSubscription: { findFirst: vi.fn() },
    paymentLog: { findFirst: vi.fn(), findMany: vi.fn() },
    $queryRaw: vi.fn(),
  }
  beforeEach(() => {
    vi.clearAllMocks()
    db.productSubscription.findFirst.mockImplementation(async ({ where }: any) => where.product.code.equals === 'focus' ? { id: 'focus' } : null)
    db.paymentLog.findFirst.mockResolvedValue({ id: 'paid-focus' })
    db.paymentLog.findMany.mockResolvedValue([{ orderReference: 'focus_1', metadata: { productId: 'focus' } }])
    db.$queryRaw.mockResolvedValue([])
  })
  it('allows a paid active Focus user with unused credit', async () => {
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(true)
    expect(db.productSubscription.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: 'u1', paidAt: { not: null }, amount: { gt: 0 }, status: { in: ['active', 'paid'] } }) }))
  })
  it.each(['trial-only', 'included-focus'])('rejects %s without an eligible paid Focus subscription', async () => {
    db.productSubscription.findFirst.mockResolvedValue(null)
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(false)
  })
  it('rejects a consumed credit', async () => {
    db.$queryRaw.mockResolvedValue([{ userId: 'u1' }])
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(false)
  })
  it('rejects conflicting active AI', async () => {
    db.productSubscription.findFirst.mockResolvedValue({ id: 'active' })
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(false)
  })
  it('rejects ambiguous historical payments', async () => {
    db.paymentLog.findMany.mockResolvedValue([{ orderReference: 'legacy', metadata: {} }])
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(false)
  })
  it('rejects Focus without a verified successful payment', async () => {
    db.paymentLog.findFirst.mockResolvedValue(null)
    expect(await canUpgradeFocusToAi('u1', db as never)).toBe(false)
  })
})
