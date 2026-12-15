import { afterAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

// Opt in against the explicitly configured target. Every operation is read-only.
const enabled = process.env.RUN_USER_SCHEMA_PARITY === '1'
describe.skipIf(!enabled)('User ABSystem trial schema parity', () => {
  const db = new PrismaClient()
  afterAll(() => db.$disconnect())

  it('has the column and recorded migration required by the generated client', async () => {
    const columns = await db.$queryRaw<Array<{ data_type: string; is_nullable: string; datetime_precision: number }>>`
      SELECT data_type, is_nullable, datetime_precision
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'User'
        AND column_name = 'absystemTrialStartedAt'
    `
    expect(columns).toEqual([{ data_type: 'timestamp without time zone', is_nullable: 'YES', datetime_precision: 3 }])

    const migrations = await db.$queryRaw<Array<{ applied: boolean }>>`
      SELECT (finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied
      FROM public._prisma_migrations
      WHERE migration_name = '20261207201625_absystem_trial_started_at'
    `
    expect(migrations).toEqual([{ applied: true }])

    // Default scalar selection exercises the same missing-column boundary as user.update.
    await db.user.findFirst()
  })
})
