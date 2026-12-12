import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ user: vi.fn(), session: vi.fn(), eventRead: vi.fn(), eventWrite: vi.fn(), subscription: vi.fn(), subscriptions: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  user: { findUnique: m.user }, zoomSession: { findUnique: m.session },
  event: { findUnique: m.eventRead, upsert: m.eventWrite },
  productSubscription: { findFirst: m.subscription, findMany: m.subscriptions },
} }))
vi.mock('@/lib/funnel/getUserFunnelStage.js', () => ({ invalidateFunnelStage: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/flow-control/service.js', () => ({ syncLifecycleForUser: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn() }))
import { activateFocusSimulationHandler, getFocusSimulationHandler } from '@/modules/subscriptions/api/test.js'
import { getUserAccessState, hasActiveFocusSubscription } from '@/modules/subscriptions/payments/focus-access.js'

function response() {
  const res = { status: vi.fn(), json: vi.fn() }
  res.status.mockReturnValue(res); res.json.mockReturnValue(res)
  return res
}
const request = { user: { id: 'tester', role: 'SUPERADMIN' }, body: { sessionId: 'session-1' } } as never

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('TEST_PAYMENT_ENABLED', 'true')
  m.user.mockResolvedValue({ id: 'tester', role: 'SUPERADMIN', deletedAt: null, testCompletedAt: null })
  m.session.mockResolvedValue({ type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' } })
  m.subscription.mockResolvedValue(null); m.subscriptions.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('isolated FOCUS test activation', () => {
  it('uses one deterministic test event and resolves access after reopening', async () => {
    let stored: any = null
    m.eventWrite.mockImplementation(async ({ create }) => stored ??= create)
    m.eventRead.mockImplementation(async () => stored)
    const first = response(); const second = response()
    await activateFocusSimulationHandler(request, first as never)
    await activateFocusSimulationHandler(request, second as never)
    expect(first.json).toHaveBeenCalledWith({ ok: true })
    expect(second.json).toHaveBeenCalledWith({ ok: true })
    expect(m.eventWrite).toHaveBeenCalledTimes(2)
    expect(stored).toMatchObject({ id: 'focus-simulation:tester', userId: 'tester', type: 'FOCUS_TEST_ACTIVATION', source: 'internal_test', payload: { sessionId: 'session-1', amountMinor: 100, currency: 'UAH', simulated: true } })
    expect(await getUserAccessState('tester')).toMatchObject({ state: 'TEST_FOCUS_ACTIVE', hasFocus: true })
    expect(await hasActiveFocusSubscription('tester')).toBe(false)
  })
  it('denies a normal user even if the request claims to be an admin', async () => {
    m.user.mockResolvedValue({ role: 'USER', deletedAt: null })
    const view = response(); const post = response()
    await getFocusSimulationHandler(request, view as never)
    await activateFocusSimulationHandler(request, post as never)
    expect(view.json).toHaveBeenCalledWith({ available: false })
    expect(post.status).toHaveBeenCalledWith(403)
    expect(m.eventWrite).not.toHaveBeenCalled()
  })
  it.each(['production', 'test'])('denies activation in %s', async mode => {
    vi.stubEnv('NODE_ENV', mode)
    const res = response()
    await activateFocusSimulationHandler(request, res as never)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(m.eventWrite).not.toHaveBeenCalled()
  })
  it('does not grant persisted test access after permission is revoked', async () => {
    m.user.mockResolvedValue({ id: 'tester', role: 'USER', deletedAt: null, testCompletedAt: null })
    m.eventRead.mockResolvedValue({ userId: 'tester', type: 'FOCUS_TEST_ACTIVATION', source: 'internal_test' })
    expect(await getUserAccessState('tester')).toMatchObject({ state: 'NO_ACCESS', hasFocus: false })
    expect(m.eventRead).not.toHaveBeenCalled()
  })
  it('denies activation when the test flag is disabled', async () => {
    vi.stubEnv('TEST_PAYMENT_ENABLED', 'false')
    const res = response()
    await activateFocusSimulationHandler(request, res as never)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(m.eventWrite).not.toHaveBeenCalled()
  })
  it('rejects sessions outside the group practice flow', async () => {
    m.session.mockResolvedValue({ type: 'INDIVIDUAL', status: 'SCHEDULED', requests: {} })
    const res = response()
    await activateFocusSimulationHandler(request, res as never)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(m.eventWrite).not.toHaveBeenCalled()
  })
})
