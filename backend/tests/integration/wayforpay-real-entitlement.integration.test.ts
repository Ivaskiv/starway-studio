import { randomUUID, createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any, externalCalls: 0 }))
vi.mock('@/db/client.js', () => ({ prisma: state.db, withRetry: async (fn: () => unknown) => fn() }))
vi.mock('@/lib/telegram.js', () => ({ bot: {}, coachBot: {}, contentBot: {}, sendOpsTelegramMessage: async () => { state.externalCalls++; return true }, sendUserTelegramMessage: async () => { state.externalCalls++; return true }, sendDedupedTelegramMessage: async () => { state.externalCalls++; return true } }))
vi.mock('@/modules/subscriptions/payments/callback/post-payment.js', () => ({ schedulePostPaymentAnalysis: () => undefined }))
vi.mock('@/modules/subscriptions/payments/callback/notifications.js', () => ({ sendAbsystemPaymentSuccessTelegramMessage: async () => { state.externalCalls++ }, sendTrialZoomPaymentSuccessTelegramMessage: async () => { state.externalCalls++ }, sendPaymentFailedTelegramMessage: async () => { state.externalCalls++ } }))

describe.skipIf(process.env.RUN_WAYFORPAY_REAL_ENTITLEMENT !== '1')('signed WayForPay callback and real entitlement', () => {
  const suffix = randomUUID(), userId = randomUUID(), expertId = randomUUID(), productId = randomUUID()
  const refs = [0, 1, 2, 3].map((n) => `trial_zoom_single_${userId}_${Date.now() + n}`)
  const outboundFetch = vi.fn(async () => { throw new Error('Outbound fetch blocked') })
  let server: any
  const target = async () => {
    for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
      const u = new URL(process.env[name] ?? '')
      if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe database URL')
    }
    const r = await state.db.$queryRaw`SELECT current_database() AS db, inet_server_port() AS port`
    if (r[0].db !== 'starway_payment_test' || r[0].port !== 5432) throw Error('Unsafe database target')
  }
  const send = async (ref: string, invalidSignature = false) => {
    await target()
    const payload = { merchantAccount: 'integration_merchant', orderReference: ref, clientAccountId: userId, amount: '1', currency: 'UAH', authCode: '123456', cardPan: '42****42', transactionStatus: 'Approved', reasonCode: '1100', merchantSignature: createHmac('md5', 'integration_secret').update(`integration_merchant;${ref};1;UAH;123456;42****42;Approved;1100`).digest('hex') }
    if (invalidSignature) payload.merchantSignature = '0'.repeat(32)
    const { request } = await import('node:http')
    return await new Promise<number>((resolve, reject) => {
      const r = request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: '/api/subscriptions/payments/wayforpay/callback', headers: { 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode ?? 0)) })
      r.on('error', reject); r.end(JSON.stringify(payload))
    })
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? ''
    if (process.env.DIRECT_URL !== url) throw Error('DIRECT_URL differs')
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe database URL')
    state.db = new PrismaClient({ datasources: { db: { url } } })
    vi.stubGlobal('fetch', outboundFetch)
    await target(); if (await state.db.product.count({ where: { code: 'trial_zoom' } })) throw Error('Refusing to replace existing trial_zoom product')
    await target(); await state.db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Integration test' } })
    await target(); await state.db.user.create({ data: { id: userId, email: `${suffix}-user@example.invalid`, expertId } })
    await target(); await state.db.product.create({ data: { id: productId, ownerId: userId, expertId, code: 'trial_zoom', name: 'Integration test', priceCents: 100, durationDays: 7 } })
    for (const [i, ref] of refs.entries()) { await target(); await state.db.checkoutSession.create({ data: { token: `${suffix}-${i}`, orderReference: ref, userId, amount: 1, currency: 'UAH', productCode: 'trial_zoom', payload: {}, expiresAt: new Date('2100-01-01') } }) }
    const express = (await import('express')).default
    const router = (await import('@/modules/subscriptions/routes.js')).default
    const app = express()
    app.use('/api/subscriptions/payments/wayforpay/callback', express.json({ verify: (req, _res, buffer) => { (req as any).wayForPayRawBody = buffer.toString('utf8') } }))
    app.use('/api/subscriptions', router)
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  }, 30000)
  it('preserves capture when a real foreign-key constraint rejects entitlement', async () => {
    let callback: Promise<number> | undefined
    await state.db.$transaction(async (tx: any) => {
      await target()
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE`
      callback = send(refs[2])
      let waiting = false
      for (let i = 0; i < 100; i++) {
        const rows = await state.db.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE '%product_subscriptions%'`
        if (rows[0].n > 0) { waiting = true; break }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      expect(waiting).toBe(true)
      await target()
      const deleted = await tx.product.deleteMany({ where: { id: productId, ownerId: userId, code: 'trial_zoom' } })
      expect(deleted.count).toBe(1)
    }, { timeout: 20000 })
    expect(await callback).toBe(500)
    const capture = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[2]}`
    expect(capture[0]?.reconciliationState).toBe('NEEDS_RECONCILIATION')
    const payment = await state.db.paymentLog.findUnique({ where: { orderReference: refs[2] } })
    expect(payment?.status).toBe('PENDING')
    expect(await state.db.productSubscription.count({ where: { userId, productId } })).toBe(0)
    await target()
    await state.db.product.create({ data: { id: productId, ownerId: userId, expertId, code: 'trial_zoom', name: 'Integration test', priceCents: 100, durationDays: 7 } })
    await send(refs[2])
    expect(await state.db.productSubscription.count({ where: { userId, productId } })).toBe(0)
    expect(await state.db.paymentLog.count({ where: { orderReference: refs[2] } })).toBe(1)
    expect((await state.db.paymentLog.findUnique({ where: { orderReference: refs[2] } }))?.status).toBe('PENDING')
    const replayCapture = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[2]}`
    expect(replayCapture[0]?.reconciliationState).toBe('NEEDS_RECONCILIATION')
    expect(await send(refs[3], true)).toBe(400)
    expect(await state.db.$queryRaw`SELECT "orderReference" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[3]}`).toHaveLength(0)
  }, 30000)
  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
    if (!state.db) return
    await target(); await state.db.$executeRaw`DELETE FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`
    await target(); await state.db.paymentLog.deleteMany({ where: { orderReference: { in: refs }, userId } })
    await target(); await state.db.checkoutSession.deleteMany({ where: { orderReference: { in: refs }, userId } })
    await target(); await state.db.subscription.deleteMany({ where: { userId, productId } })
    await target(); await state.db.productSubscription.deleteMany({ where: { userId, productId } })
    await target(); await state.db.event.deleteMany({ where: { userId } })
    await target(); await state.db.product.deleteMany({ where: { id: productId, ownerId: userId } })
    await target(); await state.db.user.deleteMany({ where: { id: userId, email: `${suffix}-user@example.invalid` } })
    await target(); await state.db.expert.deleteMany({ where: { id: expertId, email: `${suffix}@example.invalid` } })
    expect(await state.db.$queryRaw`SELECT "orderReference" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`).toHaveLength(0)
    expect(await state.db.user.count({ where: { id: userId } })).toBe(0)
    expect(await state.db.paymentLog.count({ where: { orderReference: { in: refs } } })).toBe(0)
    expect(await state.db.checkoutSession.count({ where: { orderReference: { in: refs } } })).toBe(0)
    expect(await state.db.productSubscription.count({ where: { userId, productId } })).toBe(0)
    expect(await state.db.subscription.count({ where: { userId, productId } })).toBe(0)
    expect(await state.db.event.count({ where: { userId } })).toBe(0)
    expect(await state.db.product.count({ where: { id: productId } })).toBe(0)
    expect(await state.db.expert.count({ where: { id: expertId } })).toBe(0)
    await state.db.$disconnect()
    vi.unstubAllGlobals()
  }, 30000)
  it('creates capture, payment and real seven-day entitlement without replay extension', async () => {
    const concurrent = await Promise.all([send(refs[0]), send(refs[0])])
    expect(concurrent).toContain(200)
    const first = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId } } })
    expect(first?.status).toBe('trial')
    expect(first?.trialEndsAt.getTime() - first?.paidAt.getTime()).toBe(7 * 86400000)
    expect(await state.db.paymentLog.count({ where: { orderReference: refs[0], status: 'SUCCESS' } })).toBe(1)
    const capture = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[0]}`
    expect(capture[0]?.reconciliationState).toBe('FULFILLED')
    await send(refs[0])
    const replay = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId } } })
    expect(replay?.trialEndsAt).toEqual(first?.trialEndsAt)
    expect(await state.db.paymentLog.count({ where: { orderReference: refs[0] } })).toBe(1)
    await send(refs[1])
    expect(await state.db.$queryRaw`SELECT "orderReference" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs.slice(0, 2)}::text[])`).toHaveLength(2)
    expect(await state.db.paymentLog.count({ where: { orderReference: refs[1], status: 'SUCCESS' } })).toBe(1)
    const second = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[1]}`
    expect(second[0]?.reconciliationState).toBe('FULFILLED')
    expect(outboundFetch).not.toHaveBeenCalled()
  }, 30000)
})
