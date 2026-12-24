import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { prisma } from '../../src/db/client.js'
import { NotificationJobRepository } from '../../src/services/notifications/repositories/NotificationJobRepository.js'

describe.skipIf(process.env.RUN_NOTIFICATION_OPERATOR_POSTGRES !== '1')('isolated operator job on PostgreSQL', () => {
  it('survives a competing worker, errors, retries and an expired ordinary lease', async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (process.env.NODE_ENV !== 'test' || process.env.STARWAY_ISOLATED_DB_TEST !== '1' || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw new Error('Unsafe test database')
    const db = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (db[0]?.name !== 'starway_payment_test') throw new Error('Unsafe connected database')
    const repository = new NotificationJobRepository()
    const ids: string[] = []
    const key = `operator-test:${randomUUID()}`
    const input = { type: 'AI_REMINDER' as const, payload: { event: 'TEST_ONLY', userId: randomUUID(), payload: {} }, runAt: new Date() }
    let release!: () => void
    let entered!: () => void
    const locked = new Promise<void>((resolve) => { entered = resolve })
    const unblock = new Promise<void>((resolve) => { release = resolve })
    try {
      // Do not let the actual global claim alter any pre-existing records.
      const due = await prisma.notificationJob.count({ where: { OR: [
        { status: 'PENDING', runAt: { lte: new Date() } },
        { status: 'PROCESSING', updatedAt: { lte: new Date(Date.now() - 15 * 60_000) } },
      ] } })
      expect(due).toBe(0)
      const creating = repository.createOperatorJobOnce(input, key)
      const competing = repository.claimDuePending()
      const [created, firstClaim] = await Promise.all([creating, competing])
      ids.push(created.job.id)
      expect(created.created).toBe(true)
      expect(firstClaim.some((job) => job.id === created.job.id)).toBe(false)
      const repeated = await repository.createOperatorJobOnce(input, key)
      expect(repeated).toMatchObject({ created: false, job: { id: created.job.id } })
      const delivery = repository.executeOperatorJob(created.job.id, async () => { entered(); await unblock; throw new Error('test delivery failure') })
      await locked
      expect(await repository.claimDuePending()).toEqual([])
      expect(await repository.executeOperatorJob(created.job.id, async () => { throw new Error('must not run') })).toBe('not_claimable')
      release()
      expect(await delivery).toBe('failed')
      expect(await prisma.notificationJob.findUniqueOrThrow({ where: { id: created.job.id } })).toMatchObject({ status: 'FAILED', attempts: 1 })
      await prisma.notificationJob.update({ where: { id: created.job.id }, data: { updatedAt: new Date('2000-01-01') } })
      expect(await repository.claimDuePending()).toEqual([])
      expect(await repository.executeOperatorJob(created.job.id, async () => {})).toBe('processed')
      expect(await repository.executeOperatorJob(created.job.id, async () => { throw new Error('duplicate') })).toBe('not_claimable')
      const normal = await repository.create({ type: 'AI_REMINDER', payload: { test: key }, runAt: new Date(0) })
      ids.push(normal.id)
      expect((await repository.claimDuePending()).map((job) => job.id)).toContain(normal.id)
      await prisma.notificationJob.update({ where: { id: normal.id }, data: { updatedAt: new Date('2000-01-01') } })
      const reclaimed = await repository.claimDuePending()
      expect(reclaimed).toEqual(expect.arrayContaining([expect.objectContaining({ id: normal.id, attempts: 1 })]))
    } finally {
      release()
      await prisma.notificationJob.deleteMany({ where: { id: { in: ids } } })
      await prisma.$disconnect()
    }
  }, 30000)
})
