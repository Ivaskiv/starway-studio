import { describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({ eligible: vi.fn(), findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) }))
vi.mock('@/db/client.js', () => ({ prisma: { product: { findMany: state.findMany }, enrollment: { findMany: state.findMany }, subscription: { findFirst: state.findFirst } } }))
vi.mock('@/modules/subscriptions/payments/business/checkout.js', () => ({ canUpgradeFocusToAi: state.eligible }))
vi.mock('@/modules/subscriptions/payments/focus-access.js', () => ({ getUserAccessState: vi.fn(async () => ({ state: 'NO_ACCESS', isActive: false, hasFocus: false, expiresAt: null })) }))
vi.mock('@/modules/trial/service.js', () => ({ getTrialStatus: vi.fn(async () => ({ isActive: false, daysLeft: 0 })) }))
vi.mock('@/modules/access/control.service.js', () => ({ getAccessControlState: vi.fn(async () => ({})), getUserAccess: vi.fn(async () => ({ role: 'USER', plan: 'free', trialEnd: null, abilities: {}, items: [] })) }))
vi.mock('@/modules/access/snapshot.service.js', () => ({ getAccessUserSnapshot: vi.fn(async () => ({})) }))
vi.mock('@/modules/access/trial.service.js', () => ({ hasActiveAbsystemAiEntitlement: vi.fn(() => false) }))
import { getUserSystemState } from '@/modules/access/system.service.js'

describe('access state Focus upgrade read contract', () => {
  it('exposes the shared eligibility for the authenticated user', async () => {
    state.eligible.mockResolvedValueOnce(true)
    expect((await getUserSystemState('user-1')).canUpgradeFocusToAi).toBe(true)
    expect(state.eligible).toHaveBeenCalledWith('user-1')
  })
  it('fails closed without breaking access state when eligibility cannot be read', async () => {
    state.eligible.mockRejectedValueOnce(new Error('unavailable'))
    expect((await getUserSystemState('user-1')).canUpgradeFocusToAi).toBe(false)
  })
})
