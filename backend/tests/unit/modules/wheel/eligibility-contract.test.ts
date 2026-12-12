import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { userBalanceEntry: { findFirst: state.findFirst } } }))

describe('Wheel eligibility read', () => {
  beforeEach(() => { vi.resetAllMocks() })

  it.each([
    [false, null, 'first_free_available'],
    [false, { id: 'existing' }, 'subscription_required'],
    [true, null, 'paid_access'],
  ])('returns the authoritative eligibility for subscription=%s', async (hasSubscription, record, eligibility) => {
    const { getWheelEligibilityHandler } = await import('@/modules/wheel/controller.js')
    state.findFirst.mockResolvedValue(record)
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() } as any
    await getWheelEligibilityHandler({ user: { id: 'owner' }, accessControl: { hasSubscription } } as any, res)
    expect(res.json).toHaveBeenCalledWith({ eligibility })
    if (!hasSubscription) expect(state.findFirst).toHaveBeenCalledWith({ where: { userId: 'owner' }, select: { id: true } })
  })

  it('rejects anonymous calls and fails closed on a read error', async () => {
    const { getWheelEligibilityHandler } = await import('@/modules/wheel/controller.js')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() } as any
    await getWheelEligibilityHandler({} as any, res)
    expect(res.status).toHaveBeenCalledWith(401)
    state.findFirst.mockRejectedValue(new Error('private database detail'))
    await getWheelEligibilityHandler({ user: { id: 'owner' }, accessControl: { hasSubscription: false } } as any, res)
    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ error: 'server_error' })
  })
})
