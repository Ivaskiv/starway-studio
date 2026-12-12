import { beforeEach, describe, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ role: 'USER' }))
vi.mock('@/modules/access/snapshot.service.js', () => ({
  getAccessUserSnapshot: vi.fn(async () => ({ id: 'user', role: data.role, subscription: null, fivePointsEnrollment: null, onboardingStage: null, currentStep: null, email: 'user@example.test', telegramChatId: null, telegramUserId: null, telegramLinkChatId: null, absystemAiActive: false, absystemTrialExpiresAt: null, productAccesses: [] })),
  resolveOnboardingStage: vi.fn(() => null),
  shouldLogTelegramOptionalSnapshot: vi.fn(() => false),
}))
vi.mock('@/modules/trial/service.js', () => ({ getTrialStatus: vi.fn(async () => ({ isActive: false })) }))
import { getAccessControlState } from '@/modules/access/control.service.js'

describe('server administrator access', () => {
  beforeEach(() => { data.role = 'USER' })
  it('grants an ADMIN client access without granting it to an ordinary user', async () => {
    expect((await getAccessControlState('user')).hasSubscription).toBe(false)
    data.role = 'ADMIN'
    expect(await getAccessControlState('user')).toMatchObject({ hasSubscription: true, currentFlow: 'mentor', accessLevel: 'CLIENT' })
    data.role = 'SUPERADMIN'
    expect((await getAccessControlState('user')).hasSubscription).toBe(true)
  })
})
