import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any, expertId: '', calls: [] as string[], outcome: 'approved' as 'approved' | 'failed' }))
vi.mock('@/db/client.js', () => ({ prisma: state.db }))
vi.mock('@/core/runtime/idempotency.js', () => ({ buildRuntimeTelemetry: () => ({ runtime_stage: 'payment' }), withRuntimeAdvisoryLock: async (_: unknown, fn: () => Promise<unknown>) => ({ acquired: true, value: await fn() }) }))
vi.mock('@/core/state-machine/securityFoundation.js', () => ({ buildRequestFingerprint: () => 'test' }))
vi.mock('@/lib/telegram.js', () => ({ coachBot: {}, sendOpsTelegramMessage: vi.fn() }))
vi.mock('@/modules/events/contentAttribution.service.js', () => ({ getContentAttributionEventPayload: vi.fn() }))
vi.mock('@/modules/events/service.js', () => ({ trackEvent: vi.fn() }))
vi.mock('@/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn().mockResolvedValue(null) }))
vi.mock('@/modules/subscriptions/payments/wayforpay/signature.js', () => ({ verifySignature: () => true }))
vi.mock('@/modules/subscriptions/payments/wayforpay/checkout.js', () => ({ markCheckoutSessionProcessing: vi.fn().mockResolvedValue(undefined), parseStankeyOrderReference: () => null }))
vi.mock('@/modules/subscriptions/payments/callback/failure.js', () => ({ handleFailedPayment: () => false }))
vi.mock('@/modules/subscriptions/payments/callback/focus-onboarding.js', () => ({ extractUserIdFromOrderRef: vi.fn(), sendFocusPaymentOnboardingIfNeeded: vi.fn(), enqueueFocusFirstLeadForPayment: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/callback/success.js', () => ({ handleApprovedPayment: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/callback/post-payment.js', () => ({ schedulePostPaymentAnalysis: vi.fn() }))
vi.mock('@/modules/subscriptions/payments/coach-alert.js', () => ({ alertCoachAboutPaymentIssue: vi.fn() }))
vi.mock('@/modules/ai-mentor/helpers.js', () => ({ ensureUserExpertId: async () => state.expertId }))
vi.mock('@/modules/subscriptions/payments/business/service.js', async (original) => ({ ...await original<any>(), processEcosystemPayment: async (_p: string, _plan: string, userId: string, input: { payRef: string }) => { state.calls.push(input.payRef); return state.outcome === 'approved' ? { status: 'approved', userId, productId: 'trial_zoom', expertId: state.expertId, enrollmentId: null } : { status: 'failed', userId, reason: 'TEST_ENTITLEMENT_FAILURE' } } }))

describe.skipIf(process.env.RUN_WAYFORPAY_CAPTURE_INTEGRATION !== '1')('WayForPay capture PostgreSQL', () => {
  const suffix = randomUUID()
  const userId = randomUUID()
  const expertId = randomUUID()
  const refs = [0, 1, 2, 3].map((n) => `trial_zoom_single_${userId}_${Date.now() + n}`)
  let handler: any
  const assertTarget = async () => {
    const u = new URL(process.env.DATABASE_URL ?? '')
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe DATABASE_URL')
    const r = await state.db.$queryRaw`SELECT current_database() AS db, inet_server_port() AS port`
    if (r[0].db !== 'starway_payment_test' || r[0].port !== 5432) throw Error('Unsafe connected database')
  }
  const send = async (ref: string) => {
    await assertTarget()
    const response = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
    await handler({ headers: {}, body: { order_reference: ref, amount: '1', currency: 'UAH', transaction_status: 'Approved', merchant_signature: 'test' } }, response)
    return response
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? ''
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== url) throw Error('Unsafe target')
    state.db = new PrismaClient({ datasources: { db: { url } } })
    state.expertId = expertId
    await assertTarget()
    await state.db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Integration fixture' } })
    await assertTarget()
    await state.db.user.create({ data: { id: userId, email: `${suffix}-user@example.invalid`, expertId } })
    for (const [i, ref] of refs.entries()) {
      await assertTarget()
      await state.db.checkoutSession.create({ data: { token: `${suffix}-${i}`, orderReference: ref, userId, amount: 1, currency: 'UAH', productCode: 'trial_zoom', payload: {}, expiresAt: i === 1 ? new Date('2000-01-01') : new Date('2100-01-01') } })
    }
    handler = (await import('@/modules/subscriptions/payments/callback/handler.js')).wayForPayCallback
  })
  afterAll(async () => {
    if (!state.db) return
    await assertTarget(); await state.db.$executeRaw`DELETE FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`
    await assertTarget(); await state.db.paymentLog.deleteMany({ where: { orderReference: { in: refs }, userId } })
    await assertTarget(); await state.db.checkoutSession.deleteMany({ where: { orderReference: { in: refs }, userId } })
    await assertTarget(); await state.db.user.deleteMany({ where: { id: userId, email: `${suffix}-user@example.invalid` } })
    await assertTarget(); await state.db.expert.deleteMany({ where: { id: expertId, email: `${suffix}@example.invalid` } })
    expect(await state.db.$queryRaw`SELECT "orderReference" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`).toHaveLength(0)
    expect(await state.db.paymentLog.count({ where: { orderReference: { in: refs } } })).toBe(0)
    expect(await state.db.checkoutSession.count({ where: { orderReference: { in: refs } } })).toBe(0)
    expect(await state.db.user.count({ where: { id: userId } })).toBe(0)
    expect(await state.db.expert.count({ where: { id: expertId } })).toBe(0)
    await state.db.$disconnect()
  })
  it('handles concurrent callbacks, replay, inactive checkout and failed fulfillment', async () => {
    await Promise.all([send(refs[0]), send(refs[0])])
    await send(refs[0])
    await send(refs[1])
    state.outcome = 'failed'; await send(refs[2]); state.outcome = 'approved'
    await send(refs[3])
    const rows = await state.db.$queryRaw`SELECT "orderReference", "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`
    expect(rows).toHaveLength(4)
    const byRef = Object.fromEntries(rows.map((r: any) => [r.orderReference, r.reconciliationState]))
    expect(byRef[refs[0]]).toBe('FULFILLED')
    expect(byRef[refs[1]]).toBe('NEEDS_RECONCILIATION')
    expect(byRef[refs[2]]).toBe('NEEDS_RECONCILIATION')
    expect(byRef[refs[3]]).toBe('FULFILLED')
    expect(state.calls.filter((ref) => ref === refs[0])).toHaveLength(1)
    const payments = await state.db.paymentLog.findMany({ where: { orderReference: { in: refs } }, select: { orderReference: true, status: true } })
    expect(payments).toEqual(expect.arrayContaining([{ orderReference: refs[0], status: 'SUCCESS' }, { orderReference: refs[2], status: 'PENDING' }, { orderReference: refs[3], status: 'SUCCESS' }]))
  }, 30000)
})
