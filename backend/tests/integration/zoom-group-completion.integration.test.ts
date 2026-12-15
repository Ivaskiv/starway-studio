import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const state = vi.hoisted(() => ({ db: null as any, trial: vi.fn(), send: vi.fn(), ops: vi.fn() }))
vi.mock('../../src/db/client.js', () => ({ get prisma() { return state.db }, withRetry: async (fn: () => unknown) => fn() }))
vi.mock('../../src/modules/access/service.js', () => ({ activateAbsystemTrialAfterFirstZoom: state.trial }))
vi.mock('../../src/modules/ai-operator/operator.service.js', () => ({ sendCoachZoomSummary: state.send }))
vi.mock('../../src/lib/telegram.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../../src/lib/telegram.js')>(), sendOpsTelegramMessage: state.ops }))

describe.skipIf(process.env.RUN_GROUP_COMPLETION_POSTGRES !== '1')('group completion concurrency on isolated PostgreSQL', () => {
  const expertId = randomUUID(), userId = randomUUID(), sessionId = randomUUID(), email = `${randomUUID()}@example.invalid`
  const assertTarget = async () => {
    let expectedDatabase: string | null = null
    for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
      const url = new URL(process.env[name] ?? '')
      const allowed = (url.port === '55432' && url.pathname === '/starway_payment_test') || (url.port === '55433' && url.pathname === '/starway_zoom_recovery_test')
      if (url.hostname !== '127.0.0.1' || !allowed || (expectedDatabase && expectedDatabase !== url.pathname)) throw Error('Unsafe database URL')
      expectedDatabase = url.pathname
    }
    const rows = await state.db.$queryRaw`SELECT current_database() AS db, inet_server_port() AS port`
    if (rows[0].db !== expectedDatabase?.slice(1) || rows[0].port !== 5432) throw Error('Unsafe database target')
  }
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? ''
    state.db = new PrismaClient({ datasources: { db: { url } } })
    await assertTarget(); await state.db.expert.create({ data: { id: expertId, email, displayName: 'Synthetic test' } })
    await assertTarget(); await state.db.user.create({ data: { id: userId, email: `user-${email}` } })
    await assertTarget(); await state.db.zoomSession.create({ data: { id: sessionId, expertId, topic: 'Synthetic test', scheduledAt: new Date('2026-01-05T17:00:00Z'), requests: { type: 'group_practice' } } })
    await assertTarget(); await state.db.zoomSessionAttendee.create({ data: { sessionId, userId } })
  }, 30000)
  afterAll(async () => {
    if (!state.db) return
    await assertTarget(); await state.db.zoomSessionAttendee.deleteMany({ where: { sessionId, userId } })
    await assertTarget(); await state.db.zoomSession.deleteMany({ where: { id: sessionId, expertId, topic: 'Synthetic test' } })
    await assertTarget(); await state.db.user.deleteMany({ where: { id: userId, email: `user-${email}` } })
    await assertTarget(); await state.db.expert.deleteMany({ where: { id: expertId, email } })
    expect(await state.db.zoomSession.count({ where: { id: sessionId } })).toBe(0)
    expect(await state.db.zoomSessionAttendee.count({ where: { sessionId } })).toBe(0)
    await state.db.$disconnect()
  }, 30000)
  it('serializes two distinct manual confirmations and preserves the first attendance', async () => {
    const { completeZoomSession } = await import('../../src/modules/zoom/attendance/zoom.attendance.service.js')
    const base = { sessionId, actor: { userId: 'synthetic-coach', role: 'EXPERT', expertId }, source: 'manual' as const, actualParticipantUserIds: [userId] }
    await assertTarget()
    const results = await Promise.all([completeZoomSession(base), completeZoomSession(base)])
    expect(results.every((result) => result.status === 'COMPLETED')).toBe(true)
    expect(state.trial).toHaveBeenCalledTimes(1)
    expect((await state.db.zoomSessionAttendee.findUnique({ where: { sessionId_userId: { sessionId, userId } } }))?.attended).toBe(true)
  }, 30000)
  it('persists one notification job for a concurrent coach/session/week claim', async () => {
    const { NotificationJobRepository } = await import('../../src/services/notifications/repositories/NotificationJobRepository.js')
    const key = `weekly-group-report:synthetic:${sessionId}:${randomUUID()}`
    const payload = { event: 'COACH_GROUP_REPORT_REMINDER', userId, payload: { idempotencyKey: key, sessionId } }
    const where = { payload: { path: ['payload', 'idempotencyKey'], equals: key } }
    const repository = new NotificationJobRepository()
    try {
      await assertTarget()
      const [first, second] = await Promise.all([
        repository.createOnce({ type: 'AI_REMINDER', payload, runAt: new Date('2100-01-01') }, key),
        repository.createOnce({ type: 'AI_REMINDER', payload, runAt: new Date('2100-01-01') }, key),
      ])
      expect(first.id).toBe(second.id)
      expect(await state.db.notificationJob.count({ where })).toBe(1)
    } finally {
      await assertTarget()
      const rows = await state.db.notificationJob.findMany({ where, select: { id: true, payload: true } })
      for (const row of rows) {
        if (row.payload?.userId !== userId || row.payload?.payload?.idempotencyKey !== key) throw Error('Unsafe test cleanup')
        await assertTarget(); await state.db.notificationJob.deleteMany({ where: { id: row.id, ...where } })
      }
      expect(await state.db.notificationJob.count({ where })).toBe(0)
    }
  }, 30000)
  it('deduplicates ownerless OPS jobs across concurrent scans and retries failures in the real worker', async () => {
    const ids = [randomUUID(), randomUUID()]
    const keys = ids.flatMap((id) => ['2026-11-01', '2026-11-08'].map((week) => `weekly-group-report:ops:${id}:${week}`))
    try {
      expect(await state.db.zoomSession.count({ where: { id: { not: sessionId } } })).toBe(0)
      for (const id of ids) { await assertTarget(); await state.db.zoomSession.create({ data: { id, topic: 'Synthetic ownerless', scheduledAt: new Date('2026-01-13T17:00:00Z'), requests: { type: 'group_practice' } } }) }
      const { scanUnfinishedGroupReports } = await import('../../src/services/scheduler/zoom.js')
      await assertTarget(); await Promise.all([scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z')), scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))])
      const where = { payload: { path: ['payload', 'idempotencyKey'], equals: keys[0] } }
      const jobs = await state.db.notificationJob.findMany({ where })
      expect(jobs).toHaveLength(1)
      expect(await state.db.notificationJob.count({ where: { payload: { path: ['payload', 'idempotencyKey'], equals: keys[2] } } })).toBe(1)
      expect(state.ops).not.toHaveBeenCalled()
      state.ops.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      const { processNotificationJobByIdForOperator } = await import('../../src/services/notifications/worker.js')
      await assertTarget(); expect(await processNotificationJobByIdForOperator({ jobId: jobs[0].id, operatorConfirmed: true })).toMatchObject({ status: 'retry_scheduled' })
      expect((await state.db.notificationJob.findUnique({ where: { id: jobs[0].id } })).status).toBe('PENDING')
      await assertTarget(); await state.db.notificationJob.update({ where: { id: jobs[0].id }, data: { runAt: new Date('2026-01-01') } })
      await assertTarget(); expect(await processNotificationJobByIdForOperator({ jobId: jobs[0].id, operatorConfirmed: true })).toMatchObject({ status: 'processed' })
      expect((await state.db.notificationJob.findUnique({ where: { id: jobs[0].id } })).status).toBe('DONE')
      expect(state.ops).toHaveBeenCalledTimes(2)
      await assertTarget(); await scanUnfinishedGroupReports(new Date('2026-11-08T20:00:00Z'))
      expect(await state.db.notificationJob.count({ where: { payload: { path: ['payload', 'idempotencyKey'], equals: keys[1] } } })).toBe(1)
    } finally {
      for (const key of keys) {
        const where = { payload: { path: ['payload', 'idempotencyKey'], equals: key } }
        const jobs = await state.db.notificationJob.findMany({ where })
        for (const job of jobs) {
          if (job.payload?.event !== 'OPS_OWNERLESS_GROUP_REPORT' || !ids.includes(job.payload?.payload?.sessionId)) throw Error('Unsafe cleanup')
          await assertTarget(); await state.db.notificationJob.deleteMany({ where: { id: job.id, ...where } })
        }
        expect(await state.db.notificationJob.count({ where })).toBe(0)
      }
      for (const id of ids) { await assertTarget(); await state.db.zoomSession.deleteMany({ where: { id, expertId: null, topic: 'Synthetic ownerless' } }) }
      expect(await state.db.zoomSession.count({ where: { id: { in: ids } } })).toBe(0)
    }
  }, 30000)
  it('retries a failed delivery through the real worker and records DONE only after success', async () => {
    const coachId = randomUUID(), reminderSessionId = randomUUID()
    const key = `weekly-group-report:${coachId}:${reminderSessionId}:2026-11-01`
    let jobId: string | null = null
    try {
      await assertTarget(); await state.db.user.create({ data: { id: coachId, email: `coach-${email}`, expertId, role: 'EXPERT', activeRole: 'EXPERT' } })
      await assertTarget(); await state.db.zoomSession.create({ data: { id: reminderSessionId, expertId, topic: 'Synthetic reminder', scheduledAt: new Date('2026-01-12T17:00:00Z'), requests: { type: 'group_practice' } } })
      expect(await state.db.zoomSession.count({ where: { id: { notIn: [sessionId, reminderSessionId] } } })).toBe(0)
      const { scanUnfinishedGroupReports } = await import('../../src/services/scheduler/zoom.js')
      await assertTarget()
      await scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))
      const job = await state.db.notificationJob.findFirstOrThrow({ where: { payload: { path: ['payload', 'idempotencyKey'], equals: key } } })
      jobId = job.id
      state.send.mockResolvedValueOnce([{ userId: coachId, sent: false }]).mockResolvedValueOnce([{ userId: coachId, sent: true }])
      const { processNotificationJobByIdForOperator } = await import('../../src/services/notifications/worker.js')
      await assertTarget()
      expect(await processNotificationJobByIdForOperator({ jobId, operatorConfirmed: true })).toMatchObject({ status: 'retry_scheduled' })
      expect((await state.db.notificationJob.findUnique({ where: { id: jobId } }))?.status).toBe('PENDING')
      await assertTarget(); await state.db.notificationJob.update({ where: { id: jobId }, data: { runAt: new Date('2026-01-06T00:00:00Z') } })
      await assertTarget()
      expect(await processNotificationJobByIdForOperator({ jobId, operatorConfirmed: true })).toMatchObject({ status: 'processed' })
      expect((await state.db.notificationJob.findUnique({ where: { id: jobId } }))?.status).toBe('DONE')
      const buttons = state.send.mock.calls[1][2].replyMarkup.inline_keyboard
      expect(buttons[0][0].web_app.url).toContain(`sessionId=${reminderSessionId}`)
      expect(buttons[1][0].web_app.url).toContain('completion=auto')
      const { getZoomCompletionDraft } = await import('../../src/modules/zoom/reports/zoomCompletionDraft.service.js')
      const beforeDraft = await state.db.zoomSession.findUniqueOrThrow({ where: { id: reminderSessionId } })
      const draft = await getZoomCompletionDraft({ sessionId: reminderSessionId, actor: { userId: coachId, role: 'EXPERT', expertId } })
      expect(draft).toMatchObject({ available: true, topic: 'Synthetic reminder', verifiedAttendanceCount: null })
      expect((await state.db.zoomSession.findUniqueOrThrow({ where: { id: reminderSessionId } })).updatedAt).toEqual(beforeDraft.updatedAt)
      const { completeZoomSession } = await import('../../src/modules/zoom/attendance/zoom.attendance.service.js')
      await assertTarget(); await completeZoomSession({ sessionId: reminderSessionId, source: 'manual', actor: { userId: coachId, role: 'EXPERT', expertId } })
      expect((await state.db.zoomSession.findUniqueOrThrow({ where: { id: reminderSessionId } })).status).toBe('COMPLETED')
      await assertTarget(); await scanUnfinishedGroupReports(new Date('2026-11-08T20:00:00Z'))
      expect(await state.db.notificationJob.count({ where: { payload: { path: ['payload', 'sessionId'], equals: reminderSessionId } } })).toBe(1)
    } finally {
      if (jobId) { await assertTarget(); await state.db.notificationJob.deleteMany({ where: { id: jobId, payload: { path: ['payload', 'idempotencyKey'], equals: key } } }) }
      await assertTarget(); await state.db.zoomSession.deleteMany({ where: { id: reminderSessionId, expertId, topic: 'Synthetic reminder' } })
      await assertTarget(); await state.db.user.deleteMany({ where: { id: coachId, email: `coach-${email}` } })
      expect(await state.db.zoomSession.count({ where: { id: reminderSessionId } })).toBe(0)
      if (jobId) expect(await state.db.notificationJob.count({ where: { id: jobId } })).toBe(0)
    }
  }, 30000)
})
