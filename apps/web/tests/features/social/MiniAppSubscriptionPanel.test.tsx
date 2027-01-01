import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/subscription/components/TestPaymentButton', () => ({ TestPaymentButton: () => null }))
vi.mock('@/app/hooks', () => ({ useAppSelector: () => ({ id: 'admin' }) }))
vi.mock('@/features/auth/hooks/useSystemState', () => ({ useSystemState: () => ({ accessControl: {}, subscription: null }) }))
vi.mock('@/features/auth/services/auth.slice', () => ({ selectCurrentUser: vi.fn() }))
vi.mock('@/features/analytics/services/events.api', () => ({ useTrackFrontendEventMutation: () => [vi.fn()] }))
vi.mock('@/features/trial/services/trial.api', () => ({ useGetTrialStatusQuery: () => ({ data: null }) }))
vi.mock('@/features/subscription/utils/subscriptionCheckout', () => ({ initiateSubscriptionCheckout: vi.fn(), runSuperadminSubscriptionTest: vi.fn() }))
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ canManageRoles: true }) }))
import MiniAppSubscriptionPanel from '@/features/social/components/MiniAppSubscriptionPanel'

describe('subscription panel', () => {
  it('does not expose the legacy non-isolated test payment controls', () => {
    const markup = renderToStaticMarkup(createElement(MiniAppSubscriptionPanel))
    expect(markup).not.toContain('Test monthly')
    expect(markup).not.toContain('Test yearly')
    expect(markup).toContain('Ще один trial')
  })
})
