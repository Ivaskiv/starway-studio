import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'
import express from 'express'

const state = vi.hoisted(() => ({ db: null as PrismaClient | null }))
vi.mock('../../src/db/client.js', () => ({ get prisma() { return state.db } }))
vi.mock('../../src/modules/telegram-mentor/handlers/start.js', () => ({ resolveUserState: vi.fn() }))
vi.mock('@/products/ab-system/telegram/service.js', () => ({
  markAbTestZoomRegistered: async (...args: Parameters<typeof import('../../src/products/ab-system/telegram/markers.js').markAbTestZoomRegistered>) =>
    (await import('../../src/products/ab-system/telegram/markers.js')).markAbTestZoomRegistered(...args),
}))
vi.mock('../../src/lib/telegram.js', () => ({ bot: {}, sendOpsTelegramMessage: vi.fn() }))
vi.mock('../../src/modules/zoom/core/zoom.operations.service.js', () => ({ afterZoomOperation: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../../src/modules/zoom/index.js', async () => ({
  getSessionById: (id: string) => state.db!.zoomSession.findUnique({ where: { id } }),
  assertCanBookGroupPracticeSession: vi.fn(),
  getZoomBookingNotificationContext: vi.fn().mockResolvedValue(null),
  saveBookingQuestionForAttendee: async (...args: Parameters<typeof import('../../src/modules/zoom/booking/zoom.booking.service.js').saveBookingQuestionForAttendee>) =>
    (await import('../../src/modules/zoom/booking/zoom.booking.service.js')).saveBookingQuestionForAttendee(...args),
  registerAttendee: async (...args: Parameters<typeof import('../../src/modules/zoom/booking/zoom.booking.service.js').registerAttendee>) => {
    const owner = await import('../../src/modules/zoom/booking/zoom.booking.service.js')
    return owner.registerAttendee(...args)
  },
}))

describe.skipIf(process.env.RUN_ZOOM_REGISTRATION_ATOMICITY !== '1')('Zoom registration atomicity on isolated PostgreSQL', () => {
  const userId = randomUUID(), otherUserId = randomUUID(), httpUserId = randomUUID(), sessionId = randomUUID(), secondSessionId = randomUUID(), httpSessionId = randomUUID(), legacySessionIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()], email = `atomicity-${userId}@example.invalid`, otherEmail = `atomicity-${otherUserId}@example.invalid`
  const target = () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55433' || url.pathname !== '/starway_zoom_recovery_test') throw Error('Unsafe database target')
  }
  beforeAll(async () => {
    target()
    state.db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
    const db = state.db
    const rows = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (rows[0]?.name !== 'starway_zoom_recovery_test') throw Error('Unsafe database')
    await db.$executeRaw`INSERT INTO "User" (id, email, "updatedAt") VALUES (${userId}, ${email}, NOW())`
    await db.$executeRaw`INSERT INTO "ZoomSession" (id, topic, "scheduledAt", "updatedAt") VALUES (${sessionId}, 'atomicity synthetic', '2099-01-01', NOW())`
  })
  afterAll(async () => {
    if (!state.db) return
    target()
    await state.db.runtimeOutbox.deleteMany({ where: { userId: httpUserId } })
    await state.db.event.deleteMany({ where: { userId: httpUserId } })
    await state.db.zoomSessionAttendee.deleteMany({ where: { userId: httpUserId, sessionId: httpSessionId } })
    await state.db.user.deleteMany({ where: { id: httpUserId, email: `atomicity-${httpUserId}@example.invalid` } })
    await state.db.runtimeOutbox.deleteMany({ where: { userId: otherUserId } })
    await state.db.event.deleteMany({ where: { userId: otherUserId } })
    await state.db.zoomSessionAttendee.deleteMany({ where: { userId: otherUserId, sessionId: { in: [sessionId, ...legacySessionIds] } } })
    await state.db.$executeRaw`DELETE FROM "User" WHERE id = ${otherUserId} AND email = ${otherEmail}`
    await state.db.runtimeOutbox.deleteMany({ where: { userId } })
    await state.db.event.deleteMany({ where: { userId } })
    await state.db.zoomSessionAttendee.deleteMany({ where: { userId, sessionId } })
    await state.db.zoomSessionAttendee.deleteMany({ where: { userId, sessionId: secondSessionId } })
    await state.db.zoomSessionAttendee.deleteMany({ where: { userId, sessionId: { in: legacySessionIds } } })
    await state.db.$executeRaw`DELETE FROM "ZoomSession" WHERE id = ${sessionId} AND topic = 'atomicity synthetic'`
    await state.db.$executeRaw`DELETE FROM "ZoomSession" WHERE id = ${secondSessionId} AND topic = 'atomicity synthetic'`
    await state.db.$executeRaw`DELETE FROM "ZoomSession" WHERE id = ${httpSessionId} AND topic = 'atomicity synthetic'`
    await state.db.zoomSession.deleteMany({ where: { id: { in: legacySessionIds }, topic: 'atomicity synthetic' } })
    await state.db.$executeRaw`DELETE FROM "User" WHERE id = ${userId} AND email = ${email}`
    await state.db.$disconnect()
  })
  it('rolls back the attendee when lifecycle persistence fails', async () => {
    const healthy = state.db!
    state.db = healthy.$extends({ query: { user: { async update() {
      throw Object.assign(new Error('injected missing column'), { code: 'P2022' })
    } } } }) as unknown as PrismaClient
    const { register } = await import('../../src/modules/zoom/api/controller.js')
    const next = vi.fn()
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
    await register({ user: { id: userId }, body: { sessionId } } as never, res as never, next)
    expect(next.mock.calls[0]?.[0]).toMatchObject({ code: 'P2022' })
    expect(await state.db!.zoomSessionAttendee.count({ where: { userId, sessionId } })).toBe(0)
    state.db = healthy
  }, 30000)
  it('returns the persisted attendee over HTTP for creation, retry, and question conflict', async () => {
    const { register } = await import('../../src/modules/zoom/api/controller.js')
    await state.db!.zoomSession.create({ data: { id: httpSessionId, topic: 'atomicity synthetic', scheduledAt: new Date('2099-01-01') } })
    await state.db!.user.create({ data: { id: httpUserId, email: `atomicity-${httpUserId}@example.invalid` } })
    const app = express()
    app.use(express.json())
    app.use((req, _res, next) => { (req as typeof req & { user: { id: string } }).user = { id: httpUserId }; next() })
    app.post('/zoom/register', register as never)
    const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
    })
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw Error('Missing local server address')
      const post = (questionText: string) => fetch(`http://127.0.0.1:${address.port}/zoom/register`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: httpSessionId, questionText }),
      })
      const concurrent = await Promise.all([post('HTTP question'), post('HTTP question')])
      expect(concurrent.map(response => response.status).sort()).toEqual([200, 201])
      const bodies = await Promise.all(concurrent.map(response => response.json())) as Array<{ id: string; userId: string; sessionId: string }>
      const firstBody = bodies[0]
      expect(firstBody).toMatchObject({ userId: httpUserId, sessionId: httpSessionId })
      expect(bodies[1]).toMatchObject(firstBody)
      expect(await state.db!.zoomSessionAttendee.count({ where: { userId: httpUserId, sessionId: httpSessionId } })).toBe(1)
      expect(await state.db!.runtimeOutbox.count({ where: { userId: httpUserId, type: 'ZOOM_REGISTERED' } })).toBe(1)
      expect(await state.db!.runtimeOutbox.count({ where: { userId: httpUserId, type: 'AB_TEST_ZOOM_REGISTERED' } })).toBe(1)
      const retry = await post('HTTP question')
      expect(retry.status).toBe(200)
      expect(await retry.json()).toMatchObject(firstBody)
      const conflict = await post('different HTTP question')
      expect(conflict.status).toBe(409)
      expect(await conflict.json()).toEqual({ error: 'ZOOM_BOOKING_QUESTION_ALREADY_EXISTS' })
      expect(await state.db!.zoomSessionAttendee.count({ where: { userId: httpUserId, sessionId: httpSessionId } })).toBe(1)
      expect(await state.db!.event.count({ where: { userId: httpUserId, type: 'ZOOM_BOOKING_QUESTION', payload: { path: ['sessionId'], equals: httpSessionId } } })).toBe(1)
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
  }, 30000)
  it('recovers a partial attendee and deduplicates repeated registration and event delivery', async () => {
    await state.db.zoomSessionAttendee.create({ data: { userId, sessionId } })
    const { register } = await import('../../src/modules/zoom/api/controller.js')
    const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() })
    const healthyRegistration = state.db
    const before = await state.db.user.findUniqueOrThrow({ where: { id: userId }, select: { lifecycleState: true, settings: true } })
    state.db = healthyRegistration.$extends({ query: { runtimeOutbox: { async create({ args, query }) {
      if (args.data.type === 'AB_TEST_ZOOM_REGISTERED') throw new Error('injected ABSystem outbox failure')
      return query(args)
    } } } }) as unknown as PrismaClient
    const failedNext = vi.fn()
    await register({ user: { id: userId }, body: { sessionId } } as never, response() as never, failedNext)
    expect(failedNext.mock.calls[0]?.[0]).toMatchObject({ message: 'injected ABSystem outbox failure' })
    expect(await state.db.runtimeOutbox.count({ where: { userId } })).toBe(0)
    expect(await state.db.user.findUniqueOrThrow({ where: { id: userId }, select: { lifecycleState: true, settings: true } })).toEqual(before)
    state.db = healthyRegistration
    await Promise.all(Array.from({ length: 2 }, async () => {
      const next = vi.fn(), res = response()
      await register({ user: { id: userId }, body: { sessionId } } as never, res as never, next)
      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ userId, sessionId }))
    }))
    expect(await state.db.zoomSessionAttendee.count({ where: { userId, sessionId } })).toBe(1)
    expect(await state.db.runtimeOutbox.count({ where: { userId, type: 'ZOOM_REGISTERED' } })).toBe(1)
    expect(await state.db.runtimeOutbox.count({ where: { userId, type: 'AB_TEST_ZOOM_REGISTERED' } })).toBe(1)
    for (let i = 0; i < 2; i++) {
      const next = vi.fn(), res = response()
      await register({ user: { id: userId }, body: { sessionId, questionText: 'my question' } } as never, res as never, next)
      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(200)
    }
    expect(await state.db.event.count({ where: { userId, type: 'ZOOM_BOOKING_QUESTION' } })).toBe(1)
    const conflictingResponse = response(), conflictingNext = vi.fn()
    await register({ user: { id: userId }, body: { sessionId, questionText: 'different question' } } as never, conflictingResponse as never, conflictingNext)
    expect(conflictingResponse.status).toHaveBeenCalledWith(409)
    expect(conflictingResponse.json).toHaveBeenCalledWith({ error: 'ZOOM_BOOKING_QUESTION_ALREADY_EXISTS' })
    expect(await state.db.event.count({ where: { userId, type: 'ZOOM_BOOKING_QUESTION' } })).toBe(1)
    const { processRuntimeOutbox } = await import('../../src/core/runtime/outbox.js')
    const healthy = state.db
    state.db = healthy.$extends({ query: { runtimeOutbox: { async update({ args, query }) {
      if (args.data.status === 'DONE') throw new Error('injected outbox completion failure')
      return query(args)
    } } } }) as unknown as PrismaClient
    await expect(processRuntimeOutbox()).rejects.toThrow('injected outbox completion failure')
    expect(await state.db.event.count({ where: { userId, type: { in: ['ZOOM_REGISTERED', 'AB_TEST_ZOOM_REGISTERED'] } } })).toBe(0)
    expect(await state.db.runtimeOutbox.count({ where: { userId, status: 'PENDING' } })).toBe(2)
    state.db = healthy
    await processRuntimeOutbox()
    await processRuntimeOutbox()
    expect(await state.db.event.count({ where: { userId, type: 'ZOOM_REGISTERED' } })).toBe(1)
    expect(await state.db.event.count({ where: { userId, type: 'AB_TEST_ZOOM_REGISTERED' } })).toBe(1)
    expect(await state.db.runtimeOutbox.count({ where: { userId, status: 'DONE' } })).toBe(2)
    await state.db.$executeRaw`INSERT INTO "ZoomSession" (id, topic, "scheduledAt", "updatedAt") VALUES (${secondSessionId}, 'atomicity synthetic', NOW(), NOW())`
    const secondNext = vi.fn(), secondResponse = response()
    await register({ user: { id: userId }, body: { sessionId: secondSessionId } } as never, secondResponse as never, secondNext)
    expect(secondNext).not.toHaveBeenCalled()
    expect(await state.db.zoomSessionAttendee.count({ where: { userId } })).toBe(2)
    expect(await state.db.runtimeOutbox.count({ where: { userId, type: 'ZOOM_REGISTERED' } })).toBe(2)
    await processRuntimeOutbox()
    expect(await state.db.event.count({ where: { userId, type: 'ZOOM_REGISTERED' } })).toBe(2)
    const firstAttendee = await state.db.zoomSessionAttendee.findUniqueOrThrow({ where: { sessionId_userId: { userId, sessionId } } })
    await state.db.user.create({ data: { id: otherUserId, email: otherEmail } })
    const otherResponse = response(), otherNext = vi.fn()
    await register({ user: { id: otherUserId }, body: { sessionId, questionText: 'other question' } } as never, otherResponse as never, otherNext)
    expect(otherNext).not.toHaveBeenCalled()
    expect(otherResponse.status).toHaveBeenCalledWith(201)
    const { unbookSlot } = await import('../../src/modules/zoom/booking/zoom.slot-booking.service.js')
    await unbookSlot(sessionId, userId)
    const cancelled = await state.db.event.findUniqueOrThrow({ where: { id: `zoom-booking-cancelled:${firstAttendee.id}` } })
    const rebookNext = vi.fn()
    await register({ user: { id: userId }, body: { sessionId, questionText: 'rebooked question' } } as never, response() as never, rebookNext)
    expect(rebookNext).not.toHaveBeenCalled()
    const replacement = await state.db.zoomSessionAttendee.findUniqueOrThrow({ where: { sessionId_userId: { userId, sessionId } } })
    expect(replacement.id).not.toBe(firstAttendee.id)
    await processRuntimeOutbox()
    expect(await state.db.event.count({ where: { userId, type: 'ZOOM_REGISTERED' } })).toBe(3)
    expect(await state.db.event.findUnique({ where: { id: cancelled.id } })).not.toBeNull()
    const questionEvents = await state.db.event.findMany({ where: { type: 'ZOOM_BOOKING_QUESTION' }, select: { userId: true, payload: true, createdAt: true }, orderBy: { createdAt: 'asc' } })
    const { resolveEffectiveBookingQuestions } = await import('../../src/modules/zoom/booking/zoom.booking.service.js')
    expect(resolveEffectiveBookingQuestions({ sessionId, questionEvents }).map(q => q.userId)).toEqual([otherUserId, userId])
  }, 30000)
  it('refuses to infer the owner of legacy Event or outbox history', async () => {
    const { register } = await import('../../src/modules/zoom/api/controller.js')
    for (let i = 0; i < legacySessionIds.length; i++) {
      const id = legacySessionIds[i]
      await state.db!.zoomSession.create({ data: { id, topic: 'atomicity synthetic', scheduledAt: new Date('2099-01-01') } })
      if (i === 4) {
        const res = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() })
        const next = vi.fn()
        await register({ user: { id: userId }, body: { sessionId: id } } as never, res() as never, next)
        await register({ user: { id: otherUserId }, body: { sessionId: id, questionText: 'other first question' } } as never, res() as never, next)
        await register({ user: { id: userId }, body: { sessionId: id, questionText: 'first booking question' } } as never, res() as never, next)
        expect(next).not.toHaveBeenCalled()
        const questions = await state.db!.event.findMany({ where: { type: 'ZOOM_BOOKING_QUESTION' }, select: { userId: true, payload: true, createdAt: true }, orderBy: { createdAt: 'asc' } })
        const { resolveEffectiveBookingQuestions } = await import('../../src/modules/zoom/booking/zoom.booking.service.js')
        expect(resolveEffectiveBookingQuestions({ sessionId: id, questionEvents: questions }).map(question => question.userId)).toEqual([userId, otherUserId])
        continue
      }
      if (i === 3) {
        const oldQuestion = await state.db!.event.create({ data: { userId, type: 'ZOOM_BOOKING_QUESTION', source: 'web', payload: { sessionId: id, questionText: 'old question' } } })
        const otherNext = vi.fn(), otherRes = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
        await register({ user: { id: otherUserId }, body: { sessionId: id, questionText: 'other first' } } as never, otherRes as never, otherNext)
        expect(otherRes.status).toHaveBeenCalledWith(201)
        const next = vi.fn(), res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
        await register({ user: { id: userId }, body: { sessionId: id, questionText: 'new booking question' } } as never, res as never, next)
        expect(next).not.toHaveBeenCalled()
        expect(res.status).toHaveBeenCalledWith(201)
        const retryRes = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
        await register({ user: { id: userId }, body: { sessionId: id, questionText: 'new booking question' } } as never, retryRes as never, next)
        expect(retryRes.status).toHaveBeenCalledWith(200)
        expect(await state.db!.event.findUnique({ where: { id: oldQuestion.id } })).not.toBeNull()
        expect(await state.db!.event.count({ where: { userId, type: 'ZOOM_BOOKING_QUESTION', payload: { path: ['sessionId'], equals: id } } })).toBe(2)
        const questions = await state.db!.event.findMany({ where: { type: 'ZOOM_BOOKING_QUESTION' }, select: { userId: true, payload: true, createdAt: true }, orderBy: { createdAt: 'asc' } })
        const { resolveEffectiveBookingQuestions } = await import('../../src/modules/zoom/booking/zoom.booking.service.js')
        expect(resolveEffectiveBookingQuestions({ sessionId: id, questionEvents: questions }).map(question => question.userId)).toEqual([otherUserId, userId])
        continue
      }
      const attendee = await state.db!.zoomSessionAttendee.create({ data: { userId, sessionId: id } })
      if (i === 0) await state.db!.event.create({ data: { userId, type: 'ZOOM_REGISTERED', source: 'web', payload: { sessionId: id } } })
      else if (i === 1) await state.db!.runtimeOutbox.create({ data: { userId, scope: 'event', type: 'AB_TEST_ZOOM_REGISTERED', source: 'telegram', dedupeKey: `legacy-${id}`, payload: { session_id: id } } })
      else await state.db!.event.create({ data: { userId, type: 'ZOOM_BOOKING_QUESTION', source: 'web', payload: { sessionId: id, questionText: 'prior question' } } })
      const beforeEvents = await state.db!.event.count({ where: { userId } })
      const beforeOutbox = await state.db!.runtimeOutbox.count({ where: { userId } })
      const next = vi.fn(), res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }
      await register({ user: { id: userId }, body: { sessionId: id, ...(i === 2 ? { questionText: 'new question' } : {}) } } as never, res as never, next)
      expect(next).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(409)
      expect(res.json).toHaveBeenCalledWith({ error: 'ZOOM_REGISTRATION_HISTORY_RECONCILIATION_REQUIRED' })
      expect(await state.db!.zoomSessionAttendee.findUnique({ where: { id: attendee.id } })).not.toBeNull()
      expect(await state.db!.event.count({ where: { userId } })).toBe(beforeEvents)
      expect(await state.db!.runtimeOutbox.count({ where: { userId } })).toBe(beforeOutbox)
      if (i === 2) {
        const recoveryNext = vi.fn()
        await register({ user: { id: userId }, body: { sessionId: id } } as never, res as never, recoveryNext)
        expect(recoveryNext).not.toHaveBeenCalled()
        expect(await state.db!.event.count({ where: { userId } })).toBe(beforeEvents)
        expect(await state.db!.runtimeOutbox.count({ where: { userId } })).toBe(beforeOutbox + 2)
      }
    }
  }, 30000)
})
