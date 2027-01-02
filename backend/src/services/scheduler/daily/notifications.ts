// backend/src/services/scheduler/daily.jobs.ts — daily mentor/streak notification jobs.
// Інструкція: тут щоденні нагадування, streak-логіка, weekly summary та inactive AI checks.


import { prisma,withRetry } from '../../../db/client.js'
import { runWeeklyAnalysis } from '../../../modules/ai-mentor/weekly-analysis/service.js'
import { NotificationEvent } from '../../notifications/NotificationEvent.js'
import { notificationService } from '../../notifications/NotificationService.js'
import { prepareMorningDelivery } from '../../notifications/morning.js'
import { ensureNotificationPreferenceTableAvailability,getMinutesInTimezone,getStartOfUtcDay,getWeekdayInTimezone,hasActiveSchedulerProductEntitlement,hasMentorNotificationAccess } from '../common.js'
import { withRuntimeAdvisoryLock } from '../../../core/runtime/idempotency.js'
import { getAccessControlState } from '../../../modules/access/control.service.js'
import { getJournalDayAnchor, getSessionMeta } from '../../../modules/daily-cycle/helpers.js'

function getLocalDateKey(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value
  return `${value('year')}-${value('month')}-${value('day')}`
}

const MINUTES_PER_DAY = 24 * 60
// Maximum lateness (minutes after the configured local time) at which a missed
// daily reminder is still delivered. The evening limit keeps delivery before
// the 22:00 quiet hours. TODO(confirm with coach): final evening value.
export const DAILY_EVENING_MAX_LATE_MINUTES = 60

/**
 * A missed morning reminder is caught up until the user's own evening reminder,
 * and never at or after it. Invalid times disable the catch-up (exact minute only).
 */
export function resolveMorningMaxLateMinutes(morningMinutes: number, eveningMinutes: number): number {
  if (!Number.isFinite(morningMinutes) || !Number.isFinite(eveningMinutes)) return 0
  const gap = (eveningMinutes - morningMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY
  return Math.max(0, gap - 1)
}

// A reminder for a session that is already completed that day is noise.
async function isSessionCompleted(userId: string, session: 'morning' | 'evening', scheduledAt: Date): Promise<boolean> {
  const entry = await prisma.dailyEntry.findUnique({
    where: { userId_date: { userId, date: getJournalDayAnchor(scheduledAt) } },
    select: { content: true },
  })
  if (!entry) return false
  const completedAt = getSessionMeta(entry.content, session).completedAt
  return typeof completedAt === 'string' && completedAt.trim().length > 0
}

/**
 * Returns the scheduled instant of the current local day when `now` is at most
 * `maxLateMinutes` after it, otherwise null. Computed directly, so the cost per
 * user stays constant regardless of the window length.
 */
function findCatchUpScheduledAt(
  now: Date,
  timezone: string,
  targetMinutes: number,
  maxLateMinutes: number,
): Date | null {
  const lateMinutes =
    (getMinutesInTimezone(now, timezone) - targetMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY
  if (lateMinutes > maxLateMinutes) return null
  return new Date(now.getTime() - lateMinutes * 60_000)
}

async function dispatchDailyCycleNotification(input: {
  event: NotificationEvent.DAILY_MORNING_DUE | NotificationEvent.DAILY_EVENING_DUE
  userId: string
  timezone: string
  now: Date
  scheduledAt: Date
}): Promise<boolean> {
  const localDate = getLocalDateKey(input.scheduledAt, input.timezone)
  const dailyDeliveryKey = `${input.event}:${localDate}`
  const lock = await withRuntimeAdvisoryLock({
    scope: 'daily_cycle_notification',
    type: input.event,
    source: 'scheduler',
    userId: input.userId,
    requestFingerprint: dailyDeliveryKey,
    runtimeStage: 'daily_cycle',
    orchestrationPath: ['scheduler', 'daily_cycle', input.event],
  }, async () => {
    const existing = await prisma.notification.findFirst({
      where: {
        userId: input.userId,
        data: { path: ['dailyDeliveryKey'], equals: dailyDeliveryKey },
      },
      select: { id: true },
    })
    if (existing) return false
    if (
      input.event === NotificationEvent.DAILY_MORNING_DUE
      && !(await prepareMorningDelivery(input.userId, input.scheduledAt))
    ) return false

    await notificationService.scheduleDailyCycleOnce(input.event, input.userId, input.now, localDate, input.timezone)
    return true
  })

  return lock.acquired && lock.value === true
}

export async function dailyMorningCron(): Promise<void> {
  if (!(await ensureNotificationPreferenceTableAvailability())) return
  const now = new Date()
  const preferences = await withRetry(() => prisma.notificationPreference.findMany({
    where: {
      telegramEnabled: true,
      dailyMorningEnabled: true,
    },
    select: {
      userId: true,
      dailyMorningTime: true,
      dailyEveningTime: true,
      timezone: true,
    },
  }))

  await Promise.all(preferences.map(async (preference) => {
    const scheduledAt = findCatchUpScheduledAt(now, preference.timezone, preference.dailyMorningTime, resolveMorningMaxLateMinutes(preference.dailyMorningTime, preference.dailyEveningTime))
    if (!scheduledAt) return
    if (!(await hasActiveSchedulerProductEntitlement(preference.userId, ['stankey', 'absystem'])) && !(await getAccessControlState(preference.userId)).hasSubscription) return
    if (await isSessionCompleted(preference.userId, 'morning', scheduledAt)) return
    console.info('[scheduler] morning telegram matched', {
      userId: preference.userId,
      timezone: preference.timezone,
      localMinutes: getMinutesInTimezone(now, preference.timezone),
      scheduledMinutes: preference.dailyMorningTime,
    })
    const dispatched = await dispatchDailyCycleNotification({
      event: NotificationEvent.DAILY_MORNING_DUE,
      userId: preference.userId,
      timezone: preference.timezone,
      now,
      scheduledAt,
    })
    if (!dispatched) return
    console.info('[scheduler] morning telegram dispatched', {
      userId: preference.userId,
    })
  }))
}

export async function dailyEveningCron(): Promise<void> {
  if (!(await ensureNotificationPreferenceTableAvailability())) return
  const now = new Date()
  const preferences = await withRetry(() => prisma.notificationPreference.findMany({
    where: {
      telegramEnabled: true,
      dailyEveningEnabled: true,
    },
    select: {
      userId: true,
      dailyEveningTime: true,
      timezone: true,
    },
  }))

  await Promise.all(preferences.map(async (preference) => {
    const scheduledAt = findCatchUpScheduledAt(now, preference.timezone, preference.dailyEveningTime, DAILY_EVENING_MAX_LATE_MINUTES)
    if (!scheduledAt) return
    if (!(await hasActiveSchedulerProductEntitlement(preference.userId, ['stankey', 'absystem'])) && !(await getAccessControlState(preference.userId)).hasSubscription) return
    if (await isSessionCompleted(preference.userId, 'evening', scheduledAt)) return
    console.info('[scheduler] evening telegram matched', {
      userId: preference.userId,
      timezone: preference.timezone,
      localMinutes: getMinutesInTimezone(now, preference.timezone),
      scheduledMinutes: preference.dailyEveningTime,
    })
    const dispatched = await dispatchDailyCycleNotification({
      event: NotificationEvent.DAILY_EVENING_DUE,
      userId: preference.userId,
      timezone: preference.timezone,
      now,
      scheduledAt,
    })
    if (!dispatched) return
    console.info('[scheduler] evening telegram dispatched', {
      userId: preference.userId,
    })
  }))
}

export async function streakRiskCron(): Promise<void> {
  if (!(await ensureNotificationPreferenceTableAvailability())) return
  const todayStart = getStartOfUtcDay()
  const candidates = await prisma.streak.findMany({
    where: {
      ruleKey: 'daily_checkin',
      endAt: null,
      current: { gt: 3 },
    },
    select: {
      current: true,
      userId: true,
      user: {
        select: {
          notificationPreference: {
            select: {
              telegramEnabled: true,
              streakRiskEnabled: true,
            },
          },
          dailyEntries: {
            where: { createdAt: { gte: todayStart } },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  })

  for (const candidate of candidates) {
    const preferences = candidate.user.notificationPreference
    if (!preferences?.telegramEnabled || !preferences.streakRiskEnabled) continue
    if (!(await hasMentorNotificationAccess(candidate.userId))) continue
    if (!(await hasActiveSchedulerProductEntitlement(candidate.userId, ['absystem']))) continue
    if (candidate.user.dailyEntries.length > 0) continue

    await notificationService.emit(NotificationEvent.STREAK_RISK, candidate.userId, {
      current: candidate.current,
      mode: 'risk',
    })
  }
}

export async function weeklySummaryCron(): Promise<void> {
  const now = new Date()
  const candidates = await prisma.user.findMany({
    where: {
      deletedAt: null,
      NOT: { email: { startsWith: 'telegram-guest-' } },
      OR: [
        { trialStartsAt: { not: null } },
        { trialEndsAt: { not: null } },
        { subscriptions: { some: {} } },
        { userMentors: { some: {} } },
        { dailyEntries: { some: {} } },
        { balanceEntries: { some: {} } },
      ],
    },
    select: {
      id: true,
      notificationPreference: {
        select: {
          telegramEnabled: true,
          weeklySummaryEnabled: true,
          timezone: true,
        },
      },
    },
  })

  for (const candidate of candidates) {
    const preference = candidate.notificationPreference
    const timezone = preference?.timezone ?? process.env.TZ ?? 'Europe/Kyiv'

    if (getWeekdayInTimezone(now, timezone) !== 'Sun') continue
    if (getMinutesInTimezone(now, timezone) !== 19 * 60) continue
    if (!preference?.telegramEnabled || !preference.weeklySummaryEnabled) continue
    if (!(await hasMentorNotificationAccess(candidate.id))) continue
    if (!(await hasActiveSchedulerProductEntitlement(candidate.id, ['stankey', 'absystem']))) continue

    const generated = await runWeeklyAnalysis(candidate.id)
    if (!generated) continue

    const [streak, wheels, sessions] = [
      { current: generated.userReport.streakDays },
      generated.metrics.wheels,
      generated.metrics.sessions,
    ]

    await notificationService.emit(NotificationEvent.WEEKLY_SUMMARY, candidate.id, {
      streak: streak?.current ?? 0,
      wheels,
      sessions,
    })
  }
}

export async function aiInactiveCron(): Promise<void> {
  if (!(await ensureNotificationPreferenceTableAvailability())) return
  const threshold = new Date(Date.now() - 48 * 60 * 60 * 1000)

  const mentors = await prisma.userAiMentor.findMany({
    where: {
      lastInteractionAt: { lt: threshold },
    },
    distinct: ['userId'],
    select: {
      userId: true,
      lastInteractionAt: true,
      user: {
        select: {
          notificationPreference: {
            select: {
              telegramEnabled: true,
              aiRemindersEnabled: true,
            },
          },
        },
      },
    },
  })

  for (const mentor of mentors) {
    const preferences = mentor.user.notificationPreference
    if (!preferences?.telegramEnabled || !preferences.aiRemindersEnabled) continue

    await notificationService.emit(NotificationEvent.AI_INACTIVE, mentor.userId, {
      lastInteractionAt: mentor.lastInteractionAt.toISOString(),
    })
  }
}

export async function streakBrokenCron(): Promise<void> {
  if (!(await ensureNotificationPreferenceTableAvailability())) return
  const todayStart = getStartOfUtcDay()
  const yesterdayStart = new Date(todayStart)
  yesterdayStart.setUTCDate(yesterdayStart.getUTCDate() - 1)

  const candidates = await prisma.streak.findMany({
    where: {
      ruleKey: 'daily_checkin',
      endAt: null,
      current: { gt: 1 },
      lastAt: { lt: yesterdayStart },
    },
    select: {
      userId: true,
      user: {
        select: {
          notificationPreference: {
            select: {
              telegramEnabled: true,
              streakBrokenEnabled: true,
              timezone: true,
            },
          },
        },
      },
    },
  })

  for (const candidate of candidates) {
    const preferences = candidate.user.notificationPreference
    if (!preferences?.telegramEnabled || !preferences.streakBrokenEnabled) continue
    if (!(await hasMentorNotificationAccess(candidate.userId))) continue
    if (!(await hasActiveSchedulerProductEntitlement(candidate.userId, ['absystem']))) continue
    if (getMinutesInTimezone(new Date(), preferences.timezone) !== 8 * 60) continue
    await notificationService.emit(NotificationEvent.STREAK_BROKEN, candidate.userId)
  }
}
