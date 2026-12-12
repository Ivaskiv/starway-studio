import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/db/client.js', () => ({ prisma: state.db, withRetry: async (fn: () => unknown) => fn() }))

describe.skipIf(process.env.RUN_FOCUS_CHECKOUT_INTEGRATION !== '1')('Focus upgrade checkout on isolated PostgreSQL', () => {
  const suffix = randomUUID(), userId = randomUUID(), expertId = randomUUID(), productId = randomUUID()
  const focusRef = `focus_1month_${userId}_${Date.now()}`
  let build: typeof import('@/modules/subscriptions/payments/business/checkout.js').buildEcosystemPaymentCheckoutSession
  const target = async () => {
    for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
      const u = new URL(process.env[name] ?? '')
      if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe database URL')
    }
    const rows: any[] = await state.db.$queryRaw`SELECT current_database() AS db, inet_server_port() AS port`
    if (rows[0].db !== 'starway_payment_test' || rows[0].port !== 5432) throw Error('Unsafe database target')
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? ''
    if (process.env.DIRECT_URL !== url) throw Error('Unsafe direct URL')
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1' || u.port !== '55432' || u.pathname !== '/starway_payment_test') throw Error('Unsafe database URL')
    state.db = new PrismaClient({ datasources: { db: { url } } })
    await target(); if (await state.db.product.count({ where: { code: 'focus' } })) throw Error('Existing Focus product; refusing fixture')
    await target(); await state.db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Test' } })
    await target(); await state.db.user.create({ data: { id: userId, email: `${suffix}-user@example.invalid`, expertId } })
    await target(); await state.db.product.create({ data: { id: productId, ownerId: userId, expertId, code: 'focus', name: 'Test', priceCents: 100, durationDays: 30 } })
    await target(); await state.db.productSubscription.create({ data: { userId, productId, status: 'active', paidAt: new Date(), expiresAt: new Date(Date.now() + 86400000), amount: 780 } })
    await target(); await state.db.paymentLog.create({ data: { orderReference: focusRef, userId, expertId, status: 'SUCCESS', amountCents: 78000, currency: 'UAH', processedAt: new Date(), metadata: { productId: 'focus' } } })
    build = (await import('@/modules/subscriptions/payments/business/checkout.js')).buildEcosystemPaymentCheckoutSession
  }, 30000)
  afterAll(async () => {
    if (!state.db) return
    await target(); await state.db.checkoutSession.deleteMany({ where: { userId } })
    await target(); await state.db.paymentLog.deleteMany({ where: { userId, orderReference: focusRef } })
    await target(); await state.db.productSubscription.deleteMany({ where: { userId, productId } })
    await target(); await state.db.product.deleteMany({ where: { id: productId, ownerId: userId } })
    await target(); await state.db.user.deleteMany({ where: { id: userId, email: `${suffix}-user@example.invalid` } })
    await target(); await state.db.expert.deleteMany({ where: { id: expertId, email: `${suffix}@example.invalid` } })
    expect(await state.db.user.count({ where: { id: userId } })).toBe(0)
    await state.db.$disconnect()
  }, 30000)
  it('persists one session and returns the same identity on concurrent and repeated requests', async () => {
    await target()
    const results = await Promise.all(Array.from({ length: 4 }, () => build('absystem_ai', '1month_upgrade', userId, { focusAiUpgrade: true })))
    expect(new Set(results.map((result) => result.orderReference)).size).toBe(1)
    expect(new Set(results.map((result) => result.checkoutUrl)).size).toBe(1)
    const records = await state.db.checkoutSession.findMany({ where: { userId, productCode: 'absystem_ai' } })
    expect(records).toHaveLength(1)
    expect(records[0].payload.operation).toBe('FOCUS_TO_AI_UPGRADE')
    expect(records[0].amount).toBe(1120)
    await target(); expect((await build('absystem_ai', '1month_upgrade', userId, { focusAiUpgrade: true })).orderReference).toBe(results[0].orderReference)
  }, 30000)
})
