import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import { PrismaClient } from '@starway/db/prisma-client'

const network = vi.hoisted(() => ({ telegram: vi.fn(async () => { throw new Error('test transport failure') }) }))
vi.mock('@/lib/telegram/messageFormatter.js', async (original) => ({ ...await original<object>(), sendTelegramMessage: network.telegram }))
vi.mock('@/lib/openai.js', () => ({ openai: { chat: { completions: { create: vi.fn(async () => { throw new Error('test AI unavailable') }) } } } }))

describe.skipIf(process.env.RUN_WHEEL_HTTP_INTEGRATION !== '1')('authenticated Wheel HTTP contract on isolated PostgreSQL', () => {
  const expertId = randomUUID(), userId = randomUUID(), configId = randomUUID(), moduleId = randomUUID(), suffix = randomUUID()
  let db: PrismaClient, server: Server, base: string, token: string
  const assertTarget = async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe database target')
    const rows = await db.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`
    if (rows[0]?.db !== 'starway_payment_test') throw Error('Unsafe database target')
  }
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw Error('Unsafe database target')
    db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
    await assertTarget()
    // Verify the actual application singleton before creating any fixture records.
    const runtime = await import('@starway/db')
    const target = runtime.getRuntimePrismaDatasourceTarget()
    if (target.host !== '127.0.0.1' || target.port !== '55432') throw Error('Unsafe application database target')
    const singletonRows = await runtime.prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`
    if (singletonRows[0]?.db !== 'starway_payment_test') throw Error('Unsafe application database name')
    await db.expert.create({ data: { id: expertId, email: `${suffix}@example.invalid`, displayName: 'Test' } })
    await db.user.create({ data: { id: userId, email: `${suffix}-user@example.invalid`, expertId, telegramChatId: `test-${suffix}`, currentStep: 'TRIAL_FINAL', trialStartsAt: new Date('2020-01-01') } })
    await db.dailyCycleLog.create({ data: { userId, date: new Date('2020-01-01') } })
    await db.balanceWheelConfig.create({ data: { id: configId, expertId, name: 'test' } })
    const access = await (await import('@/modules/access/service.js')).getAccessControlState(userId)
    expect(access.hasSubscription).toBe(false)
    expect(access.currentFlow).not.toBe('lead-magnet')
    const { generateAccessToken } = await import('@/modules/auth/service/tokens.js')
    token = generateAccessToken({ id: userId, role: 'USER', activeRole: 'USER', email: null, expertId })
    const { default: router } = await import('@/modules/wheel/routes.js')
    const app = express()
    app.use(express.json())
    app.use('/wheel', router)
    server = await new Promise<Server>((resolve) => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)) })
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('No test server address')
    base = `http://127.0.0.1:${address.port}`
  }, 30000)
  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()))
    if (!db) return
    await assertTarget()
    await db.event.deleteMany({ where: { userId } })
    await db.userBalanceEntry.deleteMany({ where: { userId } })
    await db.microTask.deleteMany({ where: { userId } })
    await db.userAiMentor.deleteMany({ where: { userId } })
    await db.aiMentor.deleteMany({ where: { expertId, slug: `mentor-${userId}` } })
    await db.fivePointsEnrollment.deleteMany({ where: { userId, moduleId } })
    await db.fivePointsModule.deleteMany({ where: { id: moduleId } })
    await db.balanceWheelConfig.deleteMany({ where: { id: configId, expertId } })
    await db.user.deleteMany({ where: { id: userId } })
    await db.expert.deleteMany({ where: { id: expertId } })
    await db.$disconnect()
  }, 30000)
  it('rejects missing and invalid credentials before writing', async () => {
    for (const authorization of [undefined, 'Bearer invalid']) {
      const response = await fetch(`${base}/wheel`, { method: 'POST', headers: authorization ? { authorization } : {} })
      expect(response.status).toBe(401)
      const eligibility = await fetch(`${base}/wheel/cooldown?eligibility=1`, { headers: authorization ? { authorization } : {} })
      expect(eligibility.status).toBe(401)
    }
    expect(await db.userBalanceEntry.count({ where: { userId } })).toBe(0)
  })
  it('validates before persistence and serializes two authenticated first submissions', async () => {
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    const eligibility = () => fetch(`${base}/wheel/cooldown?eligibility=1`, { headers })
    const first = await eligibility()
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ eligibility: 'first_free_available' })
    expect(await db.userBalanceEntry.count({ where: { userId } })).toBe(0)
    const invalid = await fetch(`${base}/wheel`, { method: 'POST', headers, body: JSON.stringify({ scores: [] }) })
    expect(invalid.status).toBe(400)
    expect(await db.userBalanceEntry.count({ where: { userId } })).toBe(0)
    const { WHEEL_SPHERES } = await import('@/modules/wheel/types.js')
    const scores = WHEEL_SPHERES.map((categoryId, i) => ({ categoryId, score: i + 1 }))
    const send = () => fetch(`${base}/wheel`, { method: 'POST', headers, body: JSON.stringify({ scores }) })
    await db.fivePointsModule.create({ data: { id: moduleId, code: `wheel-test-${suffix}`, title: 'Test' } })
    await db.fivePointsEnrollment.create({ data: { userId, moduleId } })
    const locked = await eligibility()
    expect(locked.status).toBe(403)
    expect(await locked.json()).toEqual(expect.objectContaining({ reason: 'LEAD_FLOW_LOCK' }))
    const leadBlocked = await send()
    expect(leadBlocked.status).toBe(403)
    expect(await leadBlocked.json()).toEqual(expect.objectContaining({ reason: 'LEAD_FLOW_LOCK' }))
    await db.fivePointsEnrollment.deleteMany({ where: { userId, moduleId } })
    const responses = await Promise.all([send(), send()])
    expect(responses.map(r => r.status).sort()).toEqual([201, 403])
    const denied = responses.find(r => r.status === 403)!
    expect(await denied.json()).toEqual(expect.objectContaining({ reason: 'SUBSCRIPTION_REQUIRED' }))
    const records = await db.userBalanceEntry.findMany({ where: { userId } })
    expect(records).toHaveLength(1)
    const consumed = await eligibility()
    expect(await consumed.json()).toEqual({ eligibility: 'subscription_required' })
    for (const score of scores) expect((records[0].scores as Record<string, unknown>)[score.categoryId]).toBe(score.score)
    expect(network.telegram).toHaveBeenCalledTimes(1)
    const retry = await send()
    expect(retry.status).toBe(403)
    expect(await db.userBalanceEntry.count({ where: { userId } })).toBe(1)
    expect(network.telegram).toHaveBeenCalledTimes(1)
    const pdf = await fetch(`${base}/wheel/${records[0].id}/pdf`, { headers })
    expect(pdf.status).toBe(403)
    expect(await pdf.json()).toEqual(expect.objectContaining({ reason: 'SUBSCRIPTION_REQUIRED' }))
    await db.subscription.create({ data: { userId, status: 'ACTIVE', planCode: 'test', currentPeriodEnd: new Date('2100-01-01') } })
    const paid = await eligibility()
    expect(await paid.json()).toEqual({ eligibility: 'paid_access' })
    expect((await send()).status).toBe(201)
  }, 30000)
})
