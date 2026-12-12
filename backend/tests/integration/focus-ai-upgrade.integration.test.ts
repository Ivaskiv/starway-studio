import { randomUUID, createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/db/client.js', () => ({ prisma: state.db, withRetry: async (fn: () => unknown) => fn() }))
vi.mock('@/lib/telegram.js', () => ({ bot: {}, coachBot: {}, contentBot: {}, sendOpsTelegramMessage: async () => true, sendUserTelegramMessage: async () => true, sendDedupedTelegramMessage: async () => true }))
vi.mock('@/modules/subscriptions/payments/callback/post-payment.js', () => ({ schedulePostPaymentAnalysis: () => undefined }))
vi.mock('@/modules/subscriptions/payments/callback/notifications.js', () => ({ sendAbsystemPaymentSuccessTelegramMessage: async () => undefined, sendTrialZoomPaymentSuccessTelegramMessage: async () => undefined, sendPaymentFailedTelegramMessage: async () => undefined }))

describe.skipIf(process.env.RUN_FOCUS_AI_UPGRADE_INTEGRATION !== '1')('one-time Focus AI upgrade on PostgreSQL', () => {
  const suffix = randomUUID(), userId = randomUUID(), expertId = randomUUID(), focusId = randomUUID(), aiId = randomUUID()
  const refs = [0, 1, 2, 3, 4, 5, 6].map((n) => `absystem_ai_1month_upgrade_${userId}_${Date.now() + n}`)
  const focusRef = `focus_1month_${userId}_${Date.now() - 1000}`
  const legacyRef = `legacy_unknown_${userId}_${Date.now() - 2000}`
  let server: any
  const target = async () => {
    for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
      const u = new URL(process.env[name] ?? '')
      if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe database URL')
    }
    const r = await state.db.$queryRaw`SELECT current_database() AS db, inet_server_port() AS port`
    if (r[0].db !== 'starway_payment_test' || r[0].port !== 5432) throw Error('Unsafe database target')
  }
  const send = async (ref: string) => {
    await target()
    const payload = { merchantAccount: 'integration_merchant', orderReference: ref, clientAccountId: userId, amount: '1120', currency: 'UAH', authCode: '123456', cardPan: '42****42', transactionStatus: 'Approved', reasonCode: '1100', merchantSignature: createHmac('md5', 'integration_secret').update(`integration_merchant;${ref};1120;UAH;123456;42****42;Approved;1100`).digest('hex') }
    const { request } = await import('node:http')
    return await new Promise<number>((resolve, reject) => {
      const r = request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: '/api/subscriptions/payments/wayforpay/callback', headers: { 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode ?? 0)) })
      r.on('error', reject); r.end(JSON.stringify(payload))
    })
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? ''
    if (process.env.DIRECT_URL !== url) throw Error('Unsafe direct URL')
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe target')
    state.db = new PrismaClient({ datasources: { db: { url } } })
    vi.stubGlobal('fetch', vi.fn(async () => { throw Error('Outbound blocked') }))
    await target(); if (await state.db.product.count({ where: { code: { in: ['focus', 'absystem_ai'] } } })) throw Error('Existing products: refusing fixture')
    await target(); await state.db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Integration test' } })
    await target(); await state.db.user.create({ data: { id: userId, email: `${suffix}-user@example.invalid`, expertId } })
    for (const [id, code] of [[focusId, 'focus'], [aiId, 'absystem_ai']]) { await target(); await state.db.product.create({ data: { id, ownerId: userId, expertId, code, name: 'Integration test', priceCents: 100, durationDays: 30 } }) }
    await target(); await state.db.productSubscription.create({ data: { userId, productId: focusId, status: 'active', paidAt: new Date(), expiresAt: new Date(Date.now() + 18 * 86400000), amount: 780 } })
    await target(); await state.db.paymentLog.create({ data: { orderReference: focusRef, userId, expertId, status: 'SUCCESS', amountCents: 78000, currency: 'UAH', processedAt: new Date(), metadata: { productId: 'focus', planId: '1month' } } })
    for (const [i, ref] of refs.entries()) { await target(); await state.db.checkoutSession.create({ data: { token: `${suffix}-${i}`, orderReference: ref, userId, amount: 1120, currency: 'UAH', productCode: 'absystem_ai', payload: i === 4 ? {} : { operation: i === 5 ? 'AI_RENEWAL' : 'FOCUS_TO_AI_UPGRADE' }, expiresAt: new Date('2100-01-01') } }) }
    const express = (await import('express')).default
    const router = (await import('@/modules/subscriptions/routes.js')).default
    const app = express()
    app.use('/api/subscriptions/payments/wayforpay/callback', express.json({ verify: (req, _res, b) => { (req as any).wayForPayRawBody = b.toString('utf8') } }))
    app.use('/api/subscriptions', router)
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
  }, 30000)
  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
    if (!state.db) return
    await target(); await state.db.$executeRaw`DELETE FROM "FocusAiUpgradeCredit" WHERE "userId" = ${userId}`
    await target(); await state.db.$executeRaw`DELETE FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`
    await target(); await state.db.paymentLog.deleteMany({ where: { orderReference: { in: [...refs, focusRef, legacyRef] }, userId } })
    await target(); await state.db.checkoutSession.deleteMany({ where: { orderReference: { in: refs }, userId } })
    await target(); await state.db.subscription.deleteMany({ where: { userId, productId: { in: [focusId, aiId] } } })
    await target(); await state.db.productSubscription.deleteMany({ where: { userId, productId: { in: [focusId, aiId] } } })
    await target(); await state.db.event.deleteMany({ where: { userId } })
    await target(); await state.db.product.deleteMany({ where: { id: { in: [focusId, aiId] }, ownerId: userId } })
    await target(); await state.db.user.deleteMany({ where: { id: userId, email: `${suffix}-user@example.invalid` } })
    await target(); await state.db.expert.deleteMany({ where: { id: expertId, email: `${suffix}@example.invalid` } })
    expect(await state.db.$queryRaw`SELECT "orderReference" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`).toHaveLength(0)
    expect(await state.db.user.count({ where: { id: userId } })).toBe(0)
    await state.db.$disconnect(); vi.unstubAllGlobals()
  }, 30000)
  it('does not consume credit when entitlement eligibility fails', async () => {
    await target(); await state.db.productSubscription.update({ where: { userId_productId: { userId, productId: focusId } }, data: { status: 'expired' } })
    await send(refs[2])
    expect(await state.db.$queryRaw`SELECT "userId" FROM "FocusAiUpgradeCredit" WHERE "userId" = ${userId}`).toHaveLength(0)
    expect(await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })).toBeNull()
    await target(); await state.db.productSubscription.update({ where: { userId_productId: { userId, productId: focusId } }, data: { status: 'active' } })
  }, 30000)
  it('fails closed when earlier successful payment history is ambiguous', async () => {
    await target(); await state.db.paymentLog.create({ data: { orderReference: legacyRef, userId, expertId, status: 'SUCCESS', amountCents: 100, currency: 'UAH', processedAt: new Date(), metadata: {} } })
    await send(refs[6])
    expect(await state.db.$queryRaw`SELECT "userId" FROM "FocusAiUpgradeCredit" WHERE "userId" = ${userId}`).toHaveLength(0)
    const capture: any[] = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[6]}`
    expect(capture[0]?.reconciliationState).toBe('NEEDS_RECONCILIATION')
    await target(); await state.db.paymentLog.deleteMany({ where: { orderReference: legacyRef, userId } })
  }, 30000)
  it('rolls credit back when a database invariant rejects entitlement', async () => {
    let callback: Promise<number> | undefined
    await state.db.$transaction(async (tx: any) => {
      await target()
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${aiId} FOR UPDATE`
      callback = send(refs[3])
      let waiting = false
      for (let i = 0; i < 100; i++) {
        const rows: any[] = await state.db.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND query LIKE '%product_subscriptions%'`
        if (rows[0].n > 0) { waiting = true; break }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      expect(waiting).toBe(true)
      await target(); expect((await tx.product.deleteMany({ where: { id: aiId, ownerId: userId } })).count).toBe(1)
    }, { timeout: 20000 })
    await callback
    expect(await state.db.$queryRaw`SELECT "userId" FROM "FocusAiUpgradeCredit" WHERE "userId" = ${userId}`).toHaveLength(0)
    const capture: any[] = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[3]}`
    expect(capture[0]?.reconciliationState).toBe('NEEDS_RECONCILIATION')
    await target(); await state.db.product.create({ data: { id: aiId, ownerId: userId, expertId, code: 'absystem_ai', name: 'Integration test', priceCents: 100, durationDays: 30 } })
  }, 30000)
  it('consumes once for concurrent distinct captures and replay', async () => {
    await Promise.all([send(refs[0]), send(refs[1])])
    const first = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    expect(first?.status).toBe('active')
    expect(first.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 86400000)
    expect(first.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 86400000)
    const credits: any[] = await state.db.$queryRaw`SELECT "orderReference" FROM "FocusAiUpgradeCredit" WHERE "userId" = ${userId}`
    expect(credits).toHaveLength(1)
    const captures: any[] = await state.db.$queryRaw`SELECT "orderReference", "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ANY(${refs}::text[])`
    expect(captures).toHaveLength(5)
    expect(captures.find((c) => c.orderReference === credits[0].orderReference)?.reconciliationState).toBe('FULFILLED')
    expect(captures.filter((c) => c.reconciliationState === 'NEEDS_RECONCILIATION')).toHaveLength(4)
    await send(credits[0].orderReference)
    const afterReplay = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    expect(afterReplay?.expiresAt).toEqual(first.expiresAt)
  }, 30000)
  it('reconciles an ambiguous legacy payment without extending entitlement', async () => {
    const before = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    await send(refs[4])
    const after = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    expect(after?.expiresAt).toEqual(before?.expiresAt)
    const capture: any[] = await state.db.$queryRaw`SELECT "reconciliationState" FROM "WayForPayCapture" WHERE "orderReference" = ${refs[4]}`
    expect(capture[0]?.reconciliationState).toBe('NEEDS_RECONCILIATION')
    expect((await state.db.paymentLog.findUnique({ where: { orderReference: refs[4] } }))?.status).not.toBe('SUCCESS')
  }, 30000)
  it('preserves an explicitly identified renewal', async () => {
    const before = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    await send(refs[5])
    const after = await state.db.productSubscription.findUnique({ where: { userId_productId: { userId, productId: aiId } } })
    expect(after.expiresAt.getTime() - before.expiresAt.getTime()).toBe(30 * 86400000)
    expect((await state.db.paymentLog.findUnique({ where: { orderReference: refs[5] } }))?.status).toBe('SUCCESS')
  }, 30000)
})
