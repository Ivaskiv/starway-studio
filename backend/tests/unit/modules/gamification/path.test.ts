import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/db/client.js', () => ({ prisma: {} }))
vi.mock('../../../../src/modules/gamification/service.js', () => ({ getProfile: vi.fn() }))

import { classifyAwardKey } from '../../../../src/modules/gamification/path.js'

describe('path history classification', () => {
  it.each([
    ['daily:2026-12-27:morning', 'morning'],
    ['daily:2026-12-27:evening', 'evening'],
    ['daily:2026-12-27:day', 'day'],
    ['micro:2026-12-27:t1', 'microTask'],
    ['wheel:2026-12-27', 'wheel'],
    ['mentor:2026-12-27', 'mentorChat'],
    ['unknown', 'other'],
  ])('%s -> %s', (key, kind) => expect(classifyAwardKey(key).kind).toBe(kind))

  it('reads rhythm milestone days', () => {
    expect(classifyAwardKey('rhythm:2026-12-01:7')).toEqual({ kind: 'rhythm', days: 7 })
  })
})
