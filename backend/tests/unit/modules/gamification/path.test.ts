import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../src/modules/gamification/service.js', () => ({ getProfile: vi.fn() }))

import { buildHistory, classifyAwardKey } from '../../../../src/modules/gamification/path.js'

describe('path history classification', () => {
  it.each([
    ['daily:2026-12-27:morning', 'morning'],
    ['daily:2026-12-27:evening', 'evening'],
    ['daily:2026-12-27:day', 'day'],
    ['micro:2026-12-27:t1', 'microTask'],
    ['wheel:2026-12-27', 'wheel'],
    ['mentor:2026-12-27', 'mentorChat'],
    ['conclusion:2026-12-27:s1', 'conclusion'],
    ['unknown', 'other'],
  ])('%s -> %s', (key, kind) => expect(classifyAwardKey(key).kind).toBe(kind))

  it('reads rhythm milestone days', () => {
    expect(classifyAwardKey('rhythm:2026-12-01:7')).toEqual({ kind: 'rhythm', days: 7 })
  })

  it('shows practice points and the individual badge, and drops a corrected individual badge', () => {
    const at = new Date('2026-12-28T10:00:00Z')
    const history = buildHistory([
      { awardKey: 'practice:2026-12-28:s1', xp: 20, createdAt: at },
      { awardKey: 'individual:2026-12-28:s2', xp: 0, createdAt: at },
      { awardKey: 'individual:2026-12-28:s3', xp: 0, createdAt: at },
      { awardKey: 'individual-revoke:2026-12-28:s3', xp: 0, createdAt: at },
      { awardKey: 'practice-revoke:2026-12-27:s0', xp: -20, createdAt: at },
    ])
    expect(history.map(item => item.kind)).toEqual(['practice', 'individual', 'correction'])
    expect(history[1].points).toBe(0)
  })
})
