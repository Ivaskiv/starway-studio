import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ latest: vi.fn(), event: vi.fn(), lifecycle: vi.fn() }))
vi.mock('@/modules/wheel/service.js', () => ({ getLatestWheel: state.latest }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: state.event }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: state.lifecycle }))

describe('latest Wheel read contract', () => {
  beforeEach(() => { vi.clearAllMocks(); state.event.mockResolvedValue(undefined); state.lifecycle.mockResolvedValue(null) })
  it('returns empty only when the owner query succeeds without a record', async () => {
    const { getLatestWheelHandler } = await import('@/modules/wheel/controller.js')
    state.latest.mockResolvedValue(null)
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await getLatestWheelHandler({ user: { id: 'owner' } } as any, res)
    expect(state.latest).toHaveBeenCalledWith('owner')
    expect(res.json).toHaveBeenCalledWith({ success: true, wheel: null })
    expect(res.status).not.toHaveBeenCalled()
  })
  it('returns a sanitized server error when the database read fails', async () => {
    const { getLatestWheelHandler } = await import('@/modules/wheel/controller.js')
    state.latest.mockRejectedValue(new Error('private database detail'))
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as any
    await getLatestWheelHandler({ user: { id: 'owner' } } as any, res)
    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ error: 'server_error' })
  })
})
