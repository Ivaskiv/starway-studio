import { describe, expect, it, vi } from 'vitest'

vi.mock('@/modules/access/service.ts', () => ({ getAccessControlState: vi.fn() }))

describe('wheel subscription deferral', () => {
  it.each([
    [false, 'lead-magnet', 403, 'LEAD_FLOW_LOCK'],
    [true, 'lead-magnet', 403, 'LEAD_FLOW_LOCK'],
    [false, 'normal', 0, null],
    [true, 'normal', 0, null],
  ])('preserves lead lock for subscription=%s flow=%s', async (hasSubscription, currentFlow, status, reason) => {
    const { requireClientAccess } = await import('@/modules/access/guard.ts')
    const req = { user: { id: 'owner' }, accessControl: { hasSubscription, currentFlow, hasTelegramLinked: true }, method: 'POST', originalUrl: '/wheel' } as any
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    const next = vi.fn()
    await requireClientAccess({ deferSubscriptionCheck: true })(req, res, next)
    if (status) { expect(res.status).toHaveBeenCalledWith(status); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ reason })); expect(next).not.toHaveBeenCalled() }
    else expect(next).toHaveBeenCalledOnce()
  })
  it('does not change default subscription enforcement', async () => {
    const { requireClientAccess } = await import('@/modules/access/guard.ts')
    const req = { user: { id: 'owner' }, accessControl: { hasSubscription: false, currentFlow: 'normal' }, method: 'GET', originalUrl: '/other' } as any
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await requireClientAccess(req, res, vi.fn())
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ reason: 'SUBSCRIPTION_REQUIRED' }))
  })
  it('requires subscription for an owner of a first-free Wheel PDF', async () => {
    const { requireClientAccess } = await import('@/modules/access/guard.ts')
    const req = { user: { id: 'owner' }, accessControl: { hasSubscription: false, currentFlow: 'normal', hasTelegramLinked: true }, method: 'GET', originalUrl: '/wheel/saved/pdf' } as any
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    const next = vi.fn()
    await requireClientAccess(req, res, next)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ reason: 'SUBSCRIPTION_REQUIRED' }))
    expect(next).not.toHaveBeenCalled()
  })
  it('rejects an unauthenticated PDF request', async () => {
    const { requireClientAccess } = await import('@/modules/access/guard.ts')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    const next = vi.fn()
    await requireClientAccess({} as any, res, next)
    expect(res.status).toHaveBeenCalledWith(401)
    expect(next).not.toHaveBeenCalled()
  })
  it('still rejects anonymous requests and preserves required Telegram checks', async () => {
    const { requireClientAccess } = await import('@/modules/access/guard.ts')
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    const next = vi.fn()
    await requireClientAccess({ deferSubscriptionCheck: true })({} as any, res, next)
    expect(res.status).toHaveBeenCalledWith(401)
    const req = { user: { id: 'owner' }, accessControl: { hasSubscription: false, currentFlow: 'normal', hasTelegramLinked: false }, method: 'POST', originalUrl: '/wheel' } as any
    await requireClientAccess({ deferSubscriptionCheck: true, requiresTelegram: true })(req, res, next)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ reason: 'TELEGRAM_REQUIRED' }))
    expect(next).not.toHaveBeenCalled()
  })
})
