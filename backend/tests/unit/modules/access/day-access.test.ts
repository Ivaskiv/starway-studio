import { describe, expect, it } from 'vitest'

import { hasDayAccess } from '../../../../src/modules/access/dayAccess.ts'

describe('the single rule of "My day"', () => {
  it('opens the day with a subscription, a trial or FOCUS alone', () => {
    expect(hasDayAccess({ hasSubscription: true }, 'expired')).toBe(true)
    expect(hasDayAccess({ hasSubscription: false }, 'paid')).toBe(true)
    expect(hasDayAccess({ hasSubscription: false }, 'trial')).toBe(true)
  })

  it('stays closed when nothing is active or the state is unknown', () => {
    expect(hasDayAccess({ hasSubscription: false }, 'expired')).toBe(false)
    expect(hasDayAccess(null, null)).toBe(false)
  })
})
