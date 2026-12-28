import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))

import { computeRhythm } from '../../../../src/modules/gamification/rhythm.js'

const days = (start: string, ...offsets: number[]) =>
  offsets.map(offset => new Date(Date.parse(`${start}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10))

describe('computeRhythm', () => {
  it('is empty without sessions', () => {
    expect(computeRhythm([], '2026-12-28')).toMatchObject({ current: 0, record: 0, runStart: null, activeToday: false })
  })

  it('counts consecutive days and marks today', () => {
    const state = computeRhythm(days('2026-12-22', 0, 1, 2, 3, 4, 5, 6), '2026-12-28')
    expect(state).toMatchObject({ current: 7, record: 7, runStart: '2026-12-22', activeToday: true })
  })

  it('does not count the same day twice (morning and evening)', () => {
    expect(computeRhythm(['2026-12-28', '2026-12-28'], '2026-12-28').current).toBe(1)
  })

  it('keeps the rhythm through one skipped day', () => {
    expect(computeRhythm(days('2026-12-20', 0, 1, 3, 4), '2026-12-24').current).toBe(4)
  })

  it('breaks after two skipped days in a row and starts again, keeping the record', () => {
    const state = computeRhythm(days('2026-12-10', 0, 1, 2, 3, 4, 8, 9), '2026-12-19')
    expect(state.current).toBe(2)
    expect(state.record).toBe(5)
    expect(state.runStart).toBe('2026-12-18')
  })

  it('allows only one skip per seven days', () => {
    // skips on the 2nd and the 5th day: the second skip is inside the 7-day window and breaks the run
    const state = computeRhythm(days('2026-12-01', 0, 2, 4, 5), '2026-12-06')
    expect(state.current).toBe(2)
    expect(state.record).toBe(2)
  })

  it('allows a new skip once seven days have passed since the previous one', () => {
    const active = days('2026-12-01', 0, 2, 3, 4, 5, 6, 7, 8, 10)
    expect(computeRhythm(active, '2026-12-11').current).toBe(9)
  })

  it('stays alive while the day after the last session is the only one missed, and stops after two', () => {
    const base = days('2026-12-20', 0, 1, 2)
    expect(computeRhythm(base, '2026-12-23').current).toBe(3)
    expect(computeRhythm(base, '2026-12-24').current).toBe(3)
    expect(computeRhythm(base, '2026-12-25')).toMatchObject({ current: 0, record: 3, runStart: null })
  })

  it('returns the last seven days oldest first', () => {
    const { week } = computeRhythm(['2026-12-28', '2026-12-26'], '2026-12-28')
    expect(week.map(item => item.day)[0]).toBe('2026-12-22')
    expect(week.map(item => item.active)).toEqual([false, false, false, false, true, false, true])
  })
})
