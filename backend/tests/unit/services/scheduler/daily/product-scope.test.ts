import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockNotificationPreferenceFindMany = vi.fn()
const mockStreakFindMany = vi.fn()
const mockUserFindMany = vi.fn()
const mockEmit = vi.fn()
const mockScheduleDailyCycleOnce = vi.fn()
const mockGetAccessControlState = vi.fn()
const mockRunWeeklyAnalysis = vi.fn()
const mockHasActiveSchedulerProductEntitlement = vi.fn()
const mockHasMentorNotificationAccess = vi.fn()
const mockNotificationFindFirst = vi.fn()
const mockWithRuntimeAdvisoryLock = vi.fn()
const mockIsWithinScheduledMinute = vi.fn()

vi.mock('../../../../../src/db/client.ts', () => ({
  prisma: {
    notificationPreference: {
      findMany: (...args: unknown[]) => mockNotificationPreferenceFindMany(...args),
    },
    streak: {
      findMany: (...args: unknown[]) => mockStreakFindMany(...args),
    },
    user: {
      findMany: (...args: unknown[]) => mockUserFindMany(...args),
    },
    productSubscription: {
      count: vi.fn(),
    },
    notification: {
      findFirst: (...args: unknown[]) => mockNotificationFindFirst(...args),
    },
    $queryRaw: vi.fn(),
  },
  withRetry: (operation: () => unknown) => operation(),
}))

vi.mock('../../../../../src/lib/telegram.ts', () => ({
  bot: {},
  coachBot: {
    telegram: {
      sendMessage: vi.fn(),
    },
  },
  sendOpsTelegramMessage: vi.fn(),
}))

vi.mock('../../../../../src/services/notifications/NotificationService.ts', () => ({
  notificationService: {
    emit: (...args: unknown[]) => mockEmit(...args),
    scheduleDailyCycleOnce: (...args: unknown[]) => mockScheduleDailyCycleOnce(...args),
  },
}))

vi.mock('../../../../../src/modules/access/control.service.ts', () => ({ getAccessControlState: (...args: unknown[]) => mockGetAccessControlState(...args) }))

vi.mock('../../../../../src/services/scheduler/common.ts', () => ({
  ensureNotificationPreferenceTableAvailability: vi.fn(async () => true),
  getMinutesInTimezone: vi.fn(() => 19 * 60),
  getStartOfUtcDay: vi.fn(() => new Date('2026-07-27T00:00:00.000Z')),
  getWeekdayInTimezone: vi.fn(() => 'Sun'),
  hasMentorNotificationAccess: (...args: unknown[]) => mockHasMentorNotificationAccess(...args),
  hasActiveSchedulerProductEntitlement: (...args: unknown[]) => mockHasActiveSchedulerProductEntitlement(...args),
  isWithinScheduledMinute: (...args: unknown[]) => mockIsWithinScheduledMinute(...args),
}))

vi.mock('../../../../../src/core/runtime/idempotency.ts', () => ({
  withRuntimeAdvisoryLock: (...args: unknown[]) => mockWithRuntimeAdvisoryLock(...args),
}))

vi.mock('../../../../../src/modules/ai-mentor/weekly-analysis/service.ts', () => ({
  runWeeklyAnalysis: (...args: unknown[]) => mockRunWeeklyAnalysis(...args),
}))

vi.mock('../../../../../src/modules/analytics/service.ts', () => ({
  getCanonicalRevenueMetrics: vi.fn(),
}))

vi.mock('../../../../../src/services/notifications/mentorLifecycle.ts', () => ({
  resolvePausedMentorContext: vi.fn(),
}))

vi.mock('../../../../../src/services/scheduler/daily-briefing.ai.ts', () => ({
  generateAiBriefingInsights: vi.fn(),
}))

vi.mock('../../../../../src/modules/zoom/reports/zoomPostReport.types.ts', () => ({
  parseZoomPostReport: vi.fn(() => null),
}))

import { NotificationEvent } from '../../../../../src/services/notifications/NotificationEvent.ts'
import {
  dailyEveningCron,
  dailyMorningCron,
  streakRiskCron,
  weeklySummaryCron,
} from '../../../../../src/services/scheduler/daily/index.ts'

describe('daily.jobs product-scoped notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-29T06:00:00.000Z'))
    mockEmit.mockResolvedValue(undefined)
    mockScheduleDailyCycleOnce.mockResolvedValue({})
    mockGetAccessControlState.mockResolvedValue({ hasSubscription: false })
    mockNotificationFindFirst.mockResolvedValue(null)
    mockWithRuntimeAdvisoryLock.mockImplementation(async (_input, task) => ({
      acquired: true,
      value: await task(),
    }))
    mockIsWithinScheduledMinute.mockReturnValue(true)
    mockHasMentorNotificationAccess.mockResolvedValue(true)
    mockHasActiveSchedulerProductEntitlement.mockResolvedValue(true)
    mockRunWeeklyAnalysis.mockResolvedValue({
      userReport: { streakDays: 5 },
      metrics: { wheels: 2, sessions: 1 },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('skips DAILY_MORNING_DUE for a Focus-only user without absystem/stankey entitlement', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      {
        userId: 'focus-only-user',
        dailyMorningTime: 8 * 60,
        timezone: 'Europe/Kyiv',
      },
    ])
    mockHasActiveSchedulerProductEntitlement.mockResolvedValue(false)

    await dailyMorningCron()

    expect(mockHasActiveSchedulerProductEntitlement).toHaveBeenCalledWith(
      'focus-only-user',
      ['stankey', 'absystem'],
    )
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it('dispatches DAILY_MORNING_DUE when the user has an allowed product entitlement', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      {
        userId: 'absystem-user',
        dailyMorningTime: 8 * 60,
        timezone: 'Europe/Kyiv',
      },
    ])

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_MORNING_DUE,
      'absystem-user',
      expect.any(Date), '2026-03-29', 'Europe/Kyiv',
    )
  })

  it('dispatches a default 09:00 morning only at its configured minute and persists one local-day delivery key', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv' },
    ])
    mockIsWithinScheduledMinute.mockImplementation((now, timezone, scheduledMinute, tolerance) => {
      expect(tolerance).toBe(0)
      const hour = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(now)
      return Number(hour) * 60 === scheduledMinute
    })

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(1)
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_MORNING_DUE,
      'absystem-user',
      expect.any(Date), '2026-03-29', 'Europe/Kyiv',
    )
  })

  it('does not dispatch at an adjacent minute', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv' },
    ])
    mockIsWithinScheduledMinute.mockReturnValue(false)

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it('uses the enabled preference filters and sends stable local-day keys at 09:00 and 21:00', async () => {
    const queued = new Set<string>()
    mockNotificationPreferenceFindMany.mockImplementation(async ({ where }) => {
      expect(where.telegramEnabled).toBe(true)
      return where.dailyMorningEnabled
        ? [{ userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 540 }]
        : [{ userId: 'u', timezone: 'Europe/Kyiv', dailyEveningTime: 1260 }]
    })
    mockIsWithinScheduledMinute.mockImplementation((now, timezone, minutes) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now)
      return Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value) === minutes
    })
    mockScheduleDailyCycleOnce.mockImplementation(async (event, userId, _when, date) => { queued.add(`${userId}:${date}:${event}`) })
    vi.setSystemTime(new Date('2026-12-09T07:00:00Z'))
    await dailyMorningCron(); await dailyMorningCron(); await dailyEveningCron()
    vi.setSystemTime(new Date('2026-12-09T19:00:00Z'))
    await dailyEveningCron(); await dailyEveningCron(); await dailyMorningCron()
    expect([...queued].sort()).toEqual(['u:2026-12-09:DAILY_EVENING_DUE', 'u:2026-12-09:DAILY_MORNING_DUE'])
  })

  it('queues nothing when reminders are disabled', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([])
    await dailyMorningCron(); await dailyEveningCron()
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it.each([
    ['morning', '2026-03-29T06:04:00Z', 'Europe/Kyiv', 9 * 60, '2026-03-29'],
    ['evening', '2026-12-09T19:04:00Z', 'Europe/Kyiv', 21 * 60, '2026-12-09'],
    ['morning', '2026-12-09T22:04:00Z', 'Europe/Kyiv', 23 * 60 + 59, '2026-12-09'],
    ['evening', '2026-12-09T15:19:00Z', 'Asia/Kathmandu', 21 * 60, '2026-12-09'],
  ])('recovers a missed %s reminder in %s without duplicate jobs', async (kind, instant, timezone, time, localDate) => {
    vi.setSystemTime(new Date(instant))
    mockNotificationPreferenceFindMany.mockResolvedValue([{ userId: 'u', timezone, dailyMorningTime: time, dailyEveningTime: time }])
    mockIsWithinScheduledMinute.mockImplementation((tick, zone, minute) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(tick)
      return Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value) === minute
    })
    const jobs = new Set<string>()
    mockScheduleDailyCycleOnce.mockImplementation(async (event, userId, _at, day) => { jobs.add(`${userId}:${day}:${event}`) })
    const run = kind === 'morning' ? dailyMorningCron : dailyEveningCron
    await run(); await run()
    expect(jobs).toEqual(new Set([`u:${localDate}:${kind === 'morning' ? 'DAILY_MORNING_DUE' : 'DAILY_EVENING_DUE'}`]))
  })

  it('does not send before the configured minute or beyond the recovery window', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([{ userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 540 }])
    mockIsWithinScheduledMinute.mockImplementation((tick, zone, minute) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(tick)
      return Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value) === minute
    })
    vi.setSystemTime(new Date('2026-12-09T06:59:00Z')); await dailyMorningCron()
    vi.setSystemTime(new Date('2026-12-09T07:11:00Z')); await dailyMorningCron()
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it('dispatches the configured 21:00 evening in the user timezone', async () => {
    vi.setSystemTime(new Date('2026-10-25T19:00:00.000Z'))
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyEveningTime: 21 * 60, timezone: 'Europe/Kyiv' },
    ])
    mockIsWithinScheduledMinute.mockImplementation((_now, _timezone, scheduledMinute, tolerance) => {
      expect(scheduledMinute).toBe(21 * 60)
      expect(tolerance).toBe(0)
      return true
    })

    await dailyEveningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_EVENING_DUE,
      'absystem-user',
      expect.any(Date), '2026-10-25', 'Europe/Kyiv',
    )
  })

  it('keeps independently configured timezone schedules separate', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'kyiv-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv' },
      { userId: 'new-york-user', dailyMorningTime: 2 * 60, timezone: 'America/New_York' },
    ])
    mockIsWithinScheduledMinute.mockImplementation((_now, timezone, scheduledMinute, tolerance) => (
      tolerance === 0
      && ((timezone === 'Europe/Kyiv' && scheduledMinute === 9 * 60)
        || (timezone === 'America/New_York' && scheduledMinute === 2 * 60))
    ))

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(2)
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_MORNING_DUE,
      'new-york-user',
      expect.any(Date), '2026-03-29', 'America/New_York',
    )
  })

  it('does not duplicate the same local daily event across repeated ticks or restarts', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv' },
    ])
    mockNotificationFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-daily-delivery' })

    await dailyMorningCron()
    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(1)
    expect(mockNotificationFindFirst).toHaveBeenCalledTimes(2)
  })

  it('does not dispatch while another scheduler instance holds the canonical daily lock', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv' },
    ])
    mockWithRuntimeAdvisoryLock.mockResolvedValue({ acquired: false, value: null })

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
    expect(mockNotificationFindFirst).not.toHaveBeenCalled()
  })

  it('skips STREAK_RISK and WEEKLY_SUMMARY when a Focus-only user lacks the corresponding entitlement', async () => {
    mockStreakFindMany.mockResolvedValue([
      {
        current: 7,
        userId: 'focus-only-user',
        user: {
          notificationPreference: {
            telegramEnabled: true,
            streakRiskEnabled: true,
          },
          dailyEntries: [],
        },
      },
    ])
    mockUserFindMany.mockResolvedValue([
      {
        id: 'focus-only-user',
        notificationPreference: {
          telegramEnabled: true,
          weeklySummaryEnabled: true,
          timezone: 'Europe/Kyiv',
        },
      },
    ])
    mockHasActiveSchedulerProductEntitlement.mockResolvedValue(false)

    await streakRiskCron()
    await weeklySummaryCron()

    expect(mockHasActiveSchedulerProductEntitlement).toHaveBeenCalledWith(
      'focus-only-user',
      ['absystem'],
    )
    expect(mockHasActiveSchedulerProductEntitlement).toHaveBeenCalledWith(
      'focus-only-user',
      ['stankey', 'absystem'],
    )
    expect(mockEmit).not.toHaveBeenCalled()
  })
})
