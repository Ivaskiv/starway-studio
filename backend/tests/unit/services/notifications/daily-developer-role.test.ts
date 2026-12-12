import { afterEach, describe, expect, it, vi } from 'vitest'
import { canSimulateFocus } from '@/modules/subscriptions/payments/focus-access.js'
import { isNotificationRoleAllowed } from '@/services/notifications/domain/notificationRoleRules.js'
import { NotificationEvent } from '@/services/notifications/NotificationEvent.js'

afterEach(() => vi.unstubAllEnvs())
describe('daily reminder developer permission', () => {
  it('only exempts authorized development users for morning and evening', () => {
    vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('TEST_PAYMENT_ENABLED', '1')
    const user = { role: 'SUPERADMIN', deletedAt: null }
    const allowed = canSimulateFocus(user)
    expect(allowed).toBe(true)
    expect(isNotificationRoleAllowed(NotificationEvent.DAILY_MORNING_DUE, user.role, user.role, allowed)).toBe(true)
    expect(isNotificationRoleAllowed(NotificationEvent.DAILY_EVENING_DUE, user.role, user.role, allowed)).toBe(true)
    expect(isNotificationRoleAllowed(NotificationEvent.STREAK_RISK, user.role, user.role, allowed)).toBe(false)
    vi.stubEnv('TEST_PAYMENT_ENABLED', 'false')
    expect(isNotificationRoleAllowed(NotificationEvent.DAILY_MORNING_DUE, user.role, user.role, canSimulateFocus(user))).toBe(false)
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('TEST_PAYMENT_ENABLED', '1')
    expect(isNotificationRoleAllowed(NotificationEvent.DAILY_EVENING_DUE, user.role, user.role, canSimulateFocus(user))).toBe(false)
    expect(canSimulateFocus({ role: 'USER', deletedAt: null })).toBe(false)
  })
})
