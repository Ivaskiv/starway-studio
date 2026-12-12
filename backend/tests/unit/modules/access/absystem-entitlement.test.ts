import { describe, expect, it, vi } from 'vitest'
vi.mock('@/db/client.js', () => ({ prisma: {} }))
import { resolveAbsystemEntitlement } from '@/modules/access/trial.service.js'

const base = { now: new Date('2026-04-04T10:00:00Z'), isDeveloper: false, isPaid: false, hasPaidHistory: false, legacyExpiresAt: null, focusActivatedAt: new Date('2026-03-28T10:00:00Z'), trialStartedAt: null, trialEndsAt: null }
describe('ABSystem entitlement calendar', () => {
  it('allows the first morning only once seven days have elapsed since Focus activation', () => {
    expect(resolveAbsystemEntitlement({ ...base, now: new Date('2026-04-04T09:59:59Z') }).state).toBe('NOT_ELIGIBLE')
    expect(resolveAbsystemEntitlement(base)).toMatchObject({ state: 'ELIGIBLE', canStartTrial: true, canAccessDailyCycle: true, canGenerateAnalysis: false })
  })
  it('counts three Kyiv calendar days across daylight saving, not 72 hours', () => {
    const trialStartedAt = new Date('2026-03-28T21:59:00Z') // 23:59 Kyiv
    const resolve = (now: string) => resolveAbsystemEntitlement({ ...base, trialStartedAt, now: new Date(now) })
    expect(resolve('2026-03-28T21:59:00Z')).toMatchObject({ state: 'TRIAL_ACTIVE', trialDay: 1 })
    expect(resolve('2026-03-28T21:59:00Z').trialEndsAt?.toISOString()).toBe('2026-03-30T21:00:00.000Z')
    expect(resolve('2026-03-28T22:00:00Z')).toMatchObject({ state: 'TRIAL_ACTIVE', trialDay: 2 })
    expect(resolve('2026-03-29T21:00:00Z')).toMatchObject({ state: 'TRIAL_ACTIVE', trialDay: 3 })
    expect(resolve('2026-03-30T21:00:00Z')).toMatchObject({ state: 'TRIAL_EXPIRED', trialDay: 4, canAccessDailyCycle: false, canGenerateMicrotasks: false, canGenerateAnalysis: false })
  })
  it('prioritizes developer and paid access, retains legacy rights and never restarts after payment', () => {
    const expired = { ...base, trialStartedAt: new Date('2026-03-01T10:00:00Z'), hasPaidHistory: true }
    expect(resolveAbsystemEntitlement({ ...expired, isDeveloper: true }).state).toBe('DEVELOPER')
    expect(resolveAbsystemEntitlement({ ...expired, isPaid: true }).state).toBe('PAID')
    expect(resolveAbsystemEntitlement({ ...base, legacyExpiresAt: new Date('2026-05-01T00:00:00Z') }).state).toBe('LEGACY_ACTIVE')
    expect(resolveAbsystemEntitlement(expired)).toMatchObject({ state: 'TRIAL_EXPIRED', canStartTrial: false })
    expect(resolveAbsystemEntitlement({ ...base, hasPaidHistory: true })).toMatchObject({ state: 'TRIAL_EXPIRED', canStartTrial: false })
  })
})
