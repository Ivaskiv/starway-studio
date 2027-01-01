import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ rows: [] as unknown[] }))
vi.mock('@/db/client.js', () => ({ prisma: { dailyEntry: { findMany: async () => db.rows } } }))

import { getCachedDailyHistory, invalidateDailyHistoryCache, isTechnicalStateRow } from '../../../../src/lib/db/dailyCache.ts'

const row = (patch: Record<string, unknown>) => ({
  id: 'row', userId: 'u', expertId: 'e', state: 'STABILITY', choice: 'PENDING', drain: null, dayFact: null,
  aiAnalysis: null, microSupport: null, createdAt: new Date(), updatedAt: new Date(), content: {}, ...patch,
})
const technical = row({ id: 'technical', date: new Date('2027-01-01T00:00:00Z'), dayFact: 'State sync from wheel', aiAnalysis: 'x', content: { stateLog: {} } })

describe('technical row written by an older wheel', () => {
  beforeEach(() => invalidateDailyHistoryCache('u'))

  it('is never offered as the diary day, so its id cannot reach the answer form', async () => {
    db.rows = [technical]
    expect(await getCachedDailyHistory('u')).toEqual([])
  })

  it('does not replace the real day or its summary', async () => {
    db.rows = [technical, row({ id: 'day', date: new Date('2027-01-01T12:00:00Z'), content: { evening: { energy_in: 'так' } } })]
    expect(await getCachedDailyHistory('u')).toMatchObject([{ id: 'day', aiAnalysis: null }])
  })

  it('keeps a row that holds answers', () => {
    expect(isTechnicalStateRow({ dayFact: 'State sync from wheel', content: { stateLog: {}, morning: { focus: 'a' } } })).toBe(false)
  })
})
