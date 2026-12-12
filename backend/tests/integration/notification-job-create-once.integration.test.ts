import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../../src/db/client.js'
import { NotificationJobRepository } from '../../src/services/notifications/repositories/NotificationJobRepository.js'

// Explicit opt-in: this test creates and removes one uniquely identified job.
describe.skipIf(process.env.RUN_NOTIFICATION_JOB_POSTGRES_TESTS !== '1')('NotificationJobRepository.createOnce on PostgreSQL', () => {
  it('persists one job across repeated and concurrent calls', async () => {
    const key = `step24f-lock-verification:${randomUUID()}`
    const userId = `step24f-test:${randomUUID()}`
    const runAt = new Date('2100-01-01T00:00:00.000Z')
    const payload = { event: 'STEP24F_DIAGNOSTIC', userId, payload: { idempotencyKey: key } }
    const where = { payload: { path: ['payload', 'idempotencyKey'], equals: key } }
    const repository = new NotificationJobRepository()

    try {
      expect(await prisma.notificationJob.count({ where })).toBe(0)
      const outcomes = await Promise.allSettled([
        repository.createOnce({ type: 'AI_REMINDER', payload, runAt }, key),
        repository.createOnce({ type: 'AI_REMINDER', payload, runAt }, key),
      ])
      expect(outcomes.every((outcome) => outcome.status === 'fulfilled')).toBe(true)
      const results = outcomes.flatMap((outcome) => outcome.status === 'fulfilled' ? [outcome.value] : [])
      expect(results).toHaveLength(2)
      expect(results[1].id).toBe(results[0].id)
      const repeated = await repository.createOnce({ type: 'AI_REMINDER', payload, runAt }, key)
      expect(repeated.id).toBe(results[0].id)
      const rows = await prisma.notificationJob.findMany({ where, select: { id: true, runAt: true, payload: true } })
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ id: results[0].id, runAt, payload })
    } finally {
      const rows = await prisma.notificationJob.findMany({ where, select: { id: true, runAt: true, payload: true } })
      for (const row of rows) {
        const value = row.payload as { event?: unknown; userId?: unknown; payload?: { idempotencyKey?: unknown } }
        if (value.event !== payload.event || value.userId !== userId || value.payload?.idempotencyKey !== key || row.runAt.getTime() !== runAt.getTime()) {
          throw new Error(`Refusing to remove unverified test job ${row.id}`)
        }
        console.info('[step24f] verified test job for cleanup', { id: row.id })
        const deleted = await prisma.notificationJob.deleteMany({ where: {
          id: row.id, status: 'PENDING', runAt, payload: { path: ['payload', 'idempotencyKey'], equals: key },
        } })
        expect(deleted.count).toBe(1)
      }
      expect(await prisma.notificationJob.count({ where })).toBe(0)
    }
  }, 30000)
})
