import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockSchedule = vi.fn()
const mockGenerateZoomSessionsFromAvailabilityCron = vi.fn(async () => undefined)

vi.mock('node-cron', () => ({
  default: {
    schedule: (...args: unknown[]) => mockSchedule(...args),
  },
}))

vi.mock('../../../../src/modules/admin/content-research/service.ts', () => ({
  refreshMarketResearch: vi.fn(),
}))
vi.mock('../../../../src/modules/ai-operator/operator.service.ts', () => ({
  sendCoachZoomSummary: vi.fn(),
}))
vi.mock('../../../../src/modules/zoom/service.ts', () => ({
  resetMonthlySwapUsage: vi.fn(),
}))
vi.mock('../../../../src/modules/zoom/index.ts', () => ({
  cancelStaleBattlesCron: vi.fn(),
  expireZoomSwapRequestsCron: vi.fn(),
  scanZoomAvailabilityAutoGenerate: vi.fn(),
  syncZoomWeeklyChannelPostCron: vi.fn(),
}))
vi.mock('../../../../src/platform/index.ts', () => ({
  getProductCronProfile: vi.fn(() => ({ jobs: [] })),
}))
vi.mock('../../../../src/core/runtime/idempotency.ts', () => ({
  withRuntimeAdvisoryLock: vi.fn(async (_key: string, fn: () => Promise<void>) => fn()),
}))
vi.mock('../../../../src/lib/telegram.ts', () => ({
  bot: {},
  sendOpsTelegramMessage: vi.fn(),
}))
vi.mock('../../../../src/db/client.ts', () => ({
  prisma: {
    notification: { findFirst: vi.fn() },
    zoomSessionAttendee: { findMany: vi.fn() },
    zoomSession: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../../../../src/services/notifications/services/NotificationJobService.ts', () => ({
  notificationJobService: { isQueueAvailable: vi.fn(async () => true), enqueueOnce: vi.fn() },
}))
vi.mock('../../../../src/products/ab-system/content/abTest.followups.ts', () => ({
  AB_TEST_LIFECYCLE_REMINDERS: {},
}))
vi.mock('../../../../src/services/notifications/worker.ts', () => ({
  startNotificationJobWorker: vi.fn(),
  stopNotificationJobWorker: vi.fn(),
}))
vi.mock('../../../../src/services/runtimeOutbox/worker.ts', () => ({
  startRuntimeOutboxWorker: vi.fn(),
  stopRuntimeOutboxWorker: vi.fn(),
}))
vi.mock('../../../../src/services/scheduler/ai-seller.ts', () => ({
  aiSellerFocusCheck24hCron: vi.fn(),
  aiSellerFocusDojimBeforeZoom2Cron: vi.fn(),
  aiSellerLeadFollowup3dCron: vi.fn(),
  aiSellerLeadFollowup7dCron: vi.fn(),
  aiSellerReactivationCron: vi.fn(),
  aiSellerRetentionCron: vi.fn(),
}))
vi.mock('../../../../src/services/scheduler/billing.ts', () => ({
  scheduleBillingExpiryCheck: vi.fn(),
  scheduleBillingExpiryWarning: vi.fn(),
  scheduleInactivityComeback: vi.fn(),
}))
vi.mock('../../../../src/services/scheduler/daily/index.ts', () => ({
  aiInactiveCron: vi.fn(),
  coachDailyBriefingCron: vi.fn(),
  coachMonthlyStrategicPlannerCron: vi.fn(),
  coachWeeklyPlannerSaturdayCron: vi.fn(),
  coachWeeklyPlannerTuesdayCron: vi.fn(),
  dailyEveningCron: vi.fn(),
  dailyMorningCron: vi.fn(),
  streakBrokenCron: vi.fn(),
  streakRiskCron: vi.fn(),
  weeklyContentReminderCron: vi.fn(),
  weeklySummaryCron: vi.fn(),
}))
vi.mock('../../../../src/modules/zoom/audio/cloudinary-audio-ingest.service.ts', () => ({
  cloudinaryZoomAudioIngestCron: vi.fn(),
}))
vi.mock('../../../../src/modules/zoom/urls.ts', () => ({
  buildZoomCalendarUrl: vi.fn(() => 'https://miniapp.example/zoom-calendar'),
}))
vi.mock('../../../../src/services/scheduler/lifecycle.ts', () => ({
  mentorReadinessCheckCron: vi.fn(),
  personalProgramCheckCron: vi.fn(),
  referralCheckCron: vi.fn(),
  scheduleWinbackNotification: vi.fn(),
}))
vi.mock('../../../../src/services/scheduler/operations.ts', () => ({
  expireMicroTasksCron: vi.fn(),
  markMissedDaysCron: vi.fn(),
  microTaskReminderCron: vi.fn(),
  nudgeCron: vi.fn(),
  subscriptionExpiredCron: vi.fn(),
  subscriptionExpiringCron: vi.fn(),
  webMapBehindGoalsCron: vi.fn(),
  webMapMonthEndAnalysisCron: vi.fn(),
  webMapMonthStartReminderCron: vi.fn(),
}))

vi.mock('../../../../src/modules/zoom/notifications/zoom.notifications.ts', () => ({
  generateZoomSessionsFromAvailabilityCron: (...args: unknown[]) => mockGenerateZoomSessionsFromAvailabilityCron(...args),
}))

import { startScheduler, stopScheduler } from '../../../../src/services/scheduler/index.ts'
import { prisma } from '../../../../src/db/client.ts'

describe('zoom availability auto-generate cron registration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSchedule.mockReturnValue({
      start: vi.fn(),
      stop: vi.fn(),
      destroy: vi.fn(),
    })
  })

  afterEach(() => {
    stopScheduler()
  })

  it('registers a single daily cron for zoom availability auto-generation', () => {
    startScheduler()

    expect(
      mockSchedule.mock.calls.filter((call) => call[0] === '12 2 * * *'),
    ).toHaveLength(1)
  })

  it('registers the weekly group report at 21:00 Prague without changing Kyiv jobs', () => {
    startScheduler()
    expect(mockSchedule.mock.calls.filter((call) => call[0] === '0 21 * * 0')).toHaveLength(1)
    expect(mockSchedule.mock.calls.find((call) => call[0] === '0 21 * * 0')?.[2]).toEqual({ timezone: 'Europe/Prague' })
    expect(mockSchedule.mock.calls.find((call) => call[0] === '12 2 * * *')?.[2]).toEqual({ timezone: 'Europe/Kyiv' })
  })

  it('scans daily preferences every minute instead of only at the legacy fixed times', () => {
    startScheduler()

    expect(
      mockSchedule.mock.calls.filter((call) => call[0] === '* * * * *'),
    ).toHaveLength(3)
  })

  it('catches up availability generation when the background scheduler starts after the daily cron', async () => {
    startScheduler()

    await vi.waitFor(() => {
      expect(mockGenerateZoomSessionsFromAvailabilityCron).toHaveBeenCalledTimes(1)
    })
  })

  it('runs the group report recovery scan on scheduler startup', async () => {
    startScheduler()
    await vi.waitFor(() => expect(prisma.zoomSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ type: 'GROUP' }) })))
  })
})
