import { describe, expect, it } from 'vitest'

import { getRecoveryPolicy } from '../../../../src/modules/daily-cycle/recoveryPolicy.ts'

describe('journal day border', () => {
  it('accepts the new day right after midnight in Kyiv', () => {
    const now = new Date('2027-01-01T22:30:00.000Z') // 00:30, 2 January in Kyiv
    expect(getRecoveryPolicy('2027-01-02T12:00:00.000Z', now)).toMatchObject({ isToday: true, isRecoverable: true })
    expect(getRecoveryPolicy('2027-01-01T12:00:00.000Z', now)).toMatchObject({ isYesterday: true, isRecoverable: true })
    expect(getRecoveryPolicy('2026-12-31T12:00:00.000Z', now).isRecoverable).toBe(false)
  })
})
