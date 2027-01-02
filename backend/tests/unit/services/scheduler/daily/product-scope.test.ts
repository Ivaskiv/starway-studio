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
const mockGetMinutesInTimezone = vi.fn()
const mockDailyEntryFindUnique = vi.fn()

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
    dailyEntry: {
      findUnique: (...args: unknown[]) => mockDailyEntryFindUnique(...args),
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

vi.mock('../../../../../src/services/notifications/morning.ts', () => ({ prepareMorningDelivery: vi.fn(async () => true) }))

vi.mock('../../../../../src/services/notifications/NotificationService.ts', () => ({
  notificationService: {
    emit: (...args: unknown[]) => mockEmit(...args),
    scheduleDailyCycleOnce: (...args: unknown[]) => mockScheduleDailyCycleOnce(...args),
  },
}))

vi.mock('../../../../../src/modules/access/control.service.ts', () => ({ getAccessControlState: (...args: unknown[]) => mockGetAccessControlState(...args) }))

vi.mock('../../../../../src/services/scheduler/common.ts', () => ({
  ensureNotificationPreferenceTableAvailability: vi.fn(async () => true),
  getMinutesInTimezone: (...args: unknown[]) => mockGetMinutesInTimezone(...args),
  getStartOfUtcDay: vi.fn(() => new Date('2026-07-27T00:00:00.000Z')),
  getWeekdayInTimezone: vi.fn(() => 'Sun'),
  hasMentorNotificationAccess: (...args: unknown[]) => mockHasMentorNotificationAccess(...args),
  hasActiveSchedulerProductEntitlement: (...args: unknown[]) => mockHasActiveSchedulerProductEntitlement(...args),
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
import { resolveMorningMaxLateMinutes } from '../../../../../src/services/scheduler/daily/notifications.ts'
import {
  dailyEveningCron,
  dailyMorningCron,
  streakRiskCron,
  weeklySummaryCron,
} from '../../../../../src/services/scheduler/daily/index.ts'

function localMinutes(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date)
  return Number(parts.find(p => p.type === 'hour')?.value) * 60 + Number(parts.find(p => p.type === 'minute')?.value)
}

describe('daily.jobs product-scoped notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-29T06:00:00.000Z'))
    mockEmit.mockResolvedValue(undefined)
    mockScheduleDailyCycleOnce.mockResolvedValue({})
    mockGetAccessControlState.mockResolvedValue({ hasSubscription: false })
    mockNotificationFindFirst.mockResolvedValue(null)
    mockDailyEntryFindUnique.mockResolvedValue(null)
    mockWithRuntimeAdvisoryLock.mockImplementation(async (_input, task) => ({
      acquired: true,
      value: await task(),
    }))
    mockGetMinutesInTimezone.mockImplementation(localMinutes)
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
        dailyEveningTime: 21 * 60,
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
        dailyEveningTime: 21 * 60,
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
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 },
    ])

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(1)
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_MORNING_DUE,
      'absystem-user',
      expect.any(Date), '2026-03-29', 'Europe/Kyiv',
    )
  })

  it('does not dispatch one minute before the configured time', async () => {
    vi.setSystemTime(new Date('2026-03-29T05:59:00.000Z'))
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 },
    ])

    await dailyMorningCron()

    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it('uses the enabled preference filters and sends stable local-day keys at 09:00 and 21:00', async () => {
    const queued = new Set<string>()
    mockNotificationPreferenceFindMany.mockImplementation(async ({ where }) => {
      expect(where.telegramEnabled).toBe(true)
      return where.dailyMorningEnabled
        ? [{ userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 540, dailyEveningTime: 21 * 60 }]
        : [{ userId: 'u', timezone: 'Europe/Kyiv', dailyEveningTime: 1260 }]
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
    mockNotificationPreferenceFindMany.mockResolvedValue([{ userId: 'u', timezone, dailyMorningTime: time, dailyEveningTime: kind === 'morning' ? 21 * 60 : time }])
    const jobs = new Set<string>()
    mockScheduleDailyCycleOnce.mockImplementation(async (event, userId, _at, day) => { jobs.add(`${userId}:${day}:${event}`) })
    const run = kind === 'morning' ? dailyMorningCron : dailyEveningCron
    await run(); await run()
    expect(jobs).toEqual(new Set([`u:${localDate}:${kind === 'morning' ? 'DAILY_MORNING_DUE' : 'DAILY_EVENING_DUE'}`]))
  })

  it('does not send before the configured minute or beyond the catch-up window', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([{ userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 540, dailyEveningTime: 21 * 60 }])
    vi.setSystemTime(new Date('2026-12-09T06:59:00Z')); await dailyMorningCron()
    vi.setSystemTime(new Date('2026-12-09T19:00:00Z')); await dailyMorningCron()
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
  })

  it('dispatches the configured 21:00 evening in the user timezone', async () => {
    vi.setSystemTime(new Date('2026-10-25T19:00:00.000Z'))
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'absystem-user', dailyEveningTime: 21 * 60, timezone: 'Europe/Kyiv' },
    ])
    await dailyEveningCron()

    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_EVENING_DUE,
      'absystem-user',
      expect.any(Date), '2026-10-25', 'Europe/Kyiv',
    )
  })

  it('keeps independently configured timezone schedules separate', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'kyiv-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 },
      { userId: 'new-york-user', dailyMorningTime: 2 * 60, timezone: 'America/New_York', dailyEveningTime: 21 * 60 },
    ])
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
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 },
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
      { userId: 'absystem-user', dailyMorningTime: 9 * 60, timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 },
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
    mockGetMinutesInTimezone.mockReturnValue(19 * 60)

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
  it.each([
    ['morning', '2026-12-09T18:59:00Z', true],   // 20:59 Kyiv, last minute before the evening reminder
    ['morning', '2026-12-09T19:00:00Z', false],  // 21:00 Kyiv, the evening reminder owns this minute
    ['evening', '2026-12-09T19:59:00Z', true],   // 21:59 Kyiv, 59 min late
    ['evening', '2026-12-09T20:01:00Z', false],  // 22:01 Kyiv, inside quiet hours
  ])('catches up a missed %s reminder only inside its own window (%s)', async (kind, instant, expected) => {
    vi.setSystemTime(new Date(instant))
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 9 * 60, dailyEveningTime: 21 * 60 },
    ])
    await (kind === 'morning' ? dailyMorningCron : dailyEveningCron)()
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(expected ? 1 : 0)
  })

  it('delivers the catch-up under the local date of the missed time, not of the delivery instant', async () => {
    vi.setSystemTime(new Date('2026-12-09T22:04:00Z')) // 00:04 on 10 Dec in Kyiv
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'u', timezone: 'Europe/Kyiv', dailyEveningTime: 23 * 60 + 59 },
    ])
    await dailyEveningCron()
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledWith(
      NotificationEvent.DAILY_EVENING_DUE, 'u', expect.any(Date), '2026-12-09', 'Europe/Kyiv',
    )
  })

  it('reads the local clock once per user regardless of the catch-up window length', async () => {
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 9 * 60, dailyEveningTime: 21 * 60 },
    ])
    await dailyMorningCron()
    expect(mockGetMinutesInTimezone.mock.calls.filter(([, tz]) => tz === 'Europe/Kyiv').length).toBeLessThanOrEqual(2)
  })

  it('does not remind about a morning session already completed that day', async () => {
    vi.setSystemTime(new Date('2026-12-09T15:00:00Z')) // 17:00 Kyiv, catch-up
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 9 * 60, dailyEveningTime: 21 * 60 },
    ])
    mockDailyEntryFindUnique.mockResolvedValue({ content: { morningMeta: { completedAt: '2026-12-09T06:30:00.000Z' } } })
    await dailyMorningCron()
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
    expect(mockDailyEntryFindUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_date: { userId: 'u', date: expect.any(Date) } },
    }))
  })

  it('does not remind about an evening session already completed that day, a finished morning does not stop it', async () => {
    vi.setSystemTime(new Date('2026-12-09T19:00:00Z')) // 21:00 Kyiv
    mockNotificationPreferenceFindMany.mockResolvedValue([{ userId: 'u', timezone: 'Europe/Kyiv', dailyEveningTime: 21 * 60 }])
    mockDailyEntryFindUnique.mockResolvedValue({ content: { eveningMeta: { completedAt: '2026-12-09T18:00:00.000Z' } } })
    await dailyEveningCron()
    expect(mockScheduleDailyCycleOnce).not.toHaveBeenCalled()
    mockDailyEntryFindUnique.mockResolvedValue({ content: { morningMeta: { completedAt: '2026-12-09T05:00:00.000Z' } } })
    await dailyEveningCron()
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['no entry today', null],
    ['an unfinished morning draft', { content: { morning: { q1: 'a' }, morningMeta: { lastQuestionIndex: 1 } } }],
    ['only the evening completed', { content: { eveningMeta: { completedAt: '2026-12-09T18:00:00.000Z' } } }],
  ])('still reminds when there is %s', async (_label, entry) => {
    vi.setSystemTime(new Date('2026-12-09T15:00:00Z'))
    mockNotificationPreferenceFindMany.mockResolvedValue([
      { userId: 'u', timezone: 'Europe/Kyiv', dailyMorningTime: 9 * 60, dailyEveningTime: 21 * 60 },
    ])
    mockDailyEntryFindUnique.mockResolvedValue(entry)
    await dailyMorningCron()
    expect(mockScheduleDailyCycleOnce).toHaveBeenCalledTimes(1)
  })

  it.each([
    [9 * 60, 21 * 60, 719],
    [9 * 60, 9 * 60, 0],
    [9 * 60, 9 * 60 + 1, 0],
    [23 * 60, 8 * 60, 539],
    [Number.NaN, 21 * 60, 0],
  ])('bounds the morning catch-up before the evening reminder (%i -> %i = %i)', (morning, evening, expected) => {
    expect(resolveMorningMaxLateMinutes(morning, evening)).toBe(expected)
  })
})
