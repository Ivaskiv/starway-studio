import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ rows: [] as any[], findMany: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { userBalanceEntry: { findMany: state.findMany } } }))
import { findCompletedWheels, getWheelBefore, readSavedScores, resolveReportWeek, toCompletedWheels } from '@/modules/wheel/history.js'
import { WHEEL_SPHERES } from '@/modules/wheel/types.js'

const scores = (value: number) => ({ ...Object.fromEntries(WHEEL_SPHERES.map(id => [id, value])), __regenCount: 1 })
const row = (id: string, createdAt: string, value: number) => ({ id, createdAt: new Date(createdAt), scores: scores(value) })

describe('completed wheels', () => {
  beforeEach(() => state.findMany.mockReset())
  it('reads only real sphere scores and treats a missing sphere as unknown', () => {
    expect(readSavedScores({ finance: 0, mind: 4, __regenCount: 3, other: 9 })).toEqual([{ categoryId: 'finance', score: 0 }, { categoryId: 'mind', score: 4 }])
  })
  it('joins twins of one request but keeps equal scores given on another day', () => {
    const wheels = toCompletedWheels([row('c', '2026-12-30T10:00:00Z', 5), row('b', '2026-12-29T10:02:00Z', 5), row('a', '2026-12-29T10:00:00Z', 5)])
    expect(wheels.map(wheel => wheel.id)).toEqual(['a', 'c'])
  })
  it('compares with the previous pass, never with a twin of the same one', async () => {
    state.findMany.mockResolvedValue([row('twin', '2026-12-30T09:59:00Z', 6), row('old', '2026-12-01T10:00:00Z', 3)])
    const current = { id: 'now', createdAt: new Date('2026-12-30T10:00:00Z'), scores: readSavedScores(scores(6)) }
    expect((await getWheelBefore('user', current))?.id).toBe('old')
  })
  it('does not count inside the week a twin of a pass finished just before it', async () => {
    state.findMany.mockResolvedValue([row('twin', '2026-12-27T22:01:00Z', 5), row('before', '2026-12-27T21:58:00Z', 5)])
    expect(await findCompletedWheels('user', new Date('2026-12-27T22:00:00Z'), new Date('2027-01-03T17:00:00Z'))).toEqual([])
  })
})

describe('report week', () => {
  it.each([
    ['Europe/Kyiv', '2027-01-03T17:00:00Z', '2026-12-27T22:00:00.000Z'],
    ['America/New_York', '2027-01-04T00:00:00Z', '2026-12-28T05:00:00.000Z'],
    // Kyiv moves the clock on 28 March 2027: the week still starts at local midnight of Monday 22 March.
    ['Europe/Kyiv', '2027-03-28T16:00:00Z', '2027-03-21T22:00:00.000Z'],
    ['not/a-zone', '2027-01-03T17:00:00Z', '2026-12-27T22:00:00.000Z'],
    [null, '2027-01-03T17:00:00Z', '2026-12-27T22:00:00.000Z'],
  ])('on Sunday starts at Monday midnight in %s', (zone, end, from) => {
    expect(resolveReportWeek(new Date(end), zone).from.toISOString()).toBe(from)
  })
})
