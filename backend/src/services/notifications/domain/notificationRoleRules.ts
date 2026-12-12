import type { Role } from '@starway/db/prisma-client'

import { NotificationEvent } from '../NotificationEvent.js'

type NotificationRole = Role | 'TRIAL'

const USER_NOTIFICATION_EVENTS = new Set<NotificationEvent>([
  NotificationEvent.DAILY_MORNING_DUE,
  NotificationEvent.DAILY_EVENING_DUE,
  NotificationEvent.STREAK_RISK,
  NotificationEvent.STREAK_MILESTONE,
  NotificationEvent.STREAK_BROKEN,
  NotificationEvent.LEVEL_UP,
  NotificationEvent.NEAR_LEVEL_UP,
  NotificationEvent.WEEKLY_SUMMARY,
  NotificationEvent.AI_INACTIVE,
  NotificationEvent.SUBSCRIPTION_EXPIRING,
  NotificationEvent.SUBSCRIPTION_EXPIRED,
  NotificationEvent.POST_TRIAL_REPORTS,
  NotificationEvent.AB_TEST_FOLLOWUP,
  NotificationEvent.FOCUS_TO_AI_FIRST_LEAD,
])

export function isNotificationRoleAllowed(
  event: NotificationEvent,
  role: string | null | undefined,
  activeRole?: string | null | undefined,
  allowedDeveloper = false,
): boolean {
  if (allowedDeveloper && (event === NotificationEvent.DAILY_MORNING_DUE || event === NotificationEvent.DAILY_EVENING_DUE)) return true
  if (event === NotificationEvent.AB_TEST_FOLLOWUP) {
    return true
  }

  const normalizedRole = String(role ?? '').toUpperCase() as NotificationRole
  const normalizedActiveRole = String(activeRole ?? '').toUpperCase() as NotificationRole

  if (event === NotificationEvent.COACH_GROUP_REPORT_REMINDER) {
    const effectiveRole = normalizedActiveRole || normalizedRole
    return effectiveRole === 'EXPERT' || effectiveRole === 'SUPERADMIN'
  }

  if (event === NotificationEvent.FOCUS_TO_AI_FIRST_LEAD) {
    const effectiveRole = normalizedActiveRole || normalizedRole
    return effectiveRole === 'USER' || effectiveRole === 'TRIAL'
  }

  if (!USER_NOTIFICATION_EVENTS.has(event)) {
    return true
  }

  return (
    normalizedActiveRole === 'USER'
    || normalizedActiveRole === 'TRIAL'
    || normalizedRole === 'USER'
    || normalizedRole === 'TRIAL'
  )
}
