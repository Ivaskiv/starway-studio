import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), transaction: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { subscription: { create: mocks.create }, user: { update: mocks.update }, $transaction: mocks.transaction } }))
vi.mock('@/lib/funnel/getUserFunnelStage.js', () => ({ invalidateFunnelStage: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/flow-control/service.js', () => ({ syncLifecycleForUser: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn(async () => null) }))
import { activateSuperadminPaymentTestHandler, startSuperadminTrialTestHandler } from '@/modules/subscriptions/api/test.js'

function response() {
  const res = { status: vi.fn(), json: vi.fn() }
  res.status.mockReturnValue(res); res.json.mockReturnValue(res)
  return res
}
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
describe('legacy test subscription isolation', () => {
  it.each([startSuperadminTrialTestHandler, activateSuperadminPaymentTestHandler])('rejects canonical database writes even from a superadmin', async handler => {
    vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('STARWAY_ISOLATED_DB_TEST', '1')
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@db.example.test:5432/postgres')
    vi.stubEnv('DIRECT_URL', process.env.DATABASE_URL!)
    const res = response()
    await handler({ user: { id: 'admin', role: 'SUPERADMIN' }, body: {} } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({ error: 'isolated_test_database_required' })
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
  })
  it('keeps the existing test-payment path available for the isolated harness', async () => {
    vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('STARWAY_ISOLATED_DB_TEST', '1')
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@127.0.0.1:55432/starway_payment_test')
    vi.stubEnv('DIRECT_URL', process.env.DATABASE_URL!)
    mocks.create.mockResolvedValue({})
    const res = response()
    await activateSuperadminPaymentTestHandler({ user: { id: 'admin', role: 'SUPERADMIN' }, body: {} } as never, res as never)
    expect(mocks.create).toHaveBeenCalledOnce()
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }))
  })
  it('does not trust an isolated database URL in production', async () => {
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('STARWAY_ISOLATED_DB_TEST', '1')
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@127.0.0.1:55432/starway_payment_test')
    vi.stubEnv('DIRECT_URL', process.env.DATABASE_URL!)
    const res = response()
    await activateSuperadminPaymentTestHandler({ user: { id: 'admin', role: 'SUPERADMIN' }, body: {} } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
