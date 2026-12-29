import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), findUnique: vi.fn(), userFindMany: vi.fn(), userFindFirst: vi.fn(), enqueue: vi.fn(), send: vi.fn(), ops: vi.fn() }))
vi.mock('../../../../src/db/client.ts', () => ({ prisma: { zoomSession: { findMany: mocks.findMany, findUnique: mocks.findUnique }, user: { findMany: mocks.userFindMany, findFirst: mocks.userFindFirst } } }))
vi.mock('../../../../src/modules/ai-operator/operator.service.ts', () => ({ sendCoachZoomSummary: mocks.send }))
vi.mock('../../../../src/services/notifications/services/NotificationJobService.ts', () => ({ notificationJobService: { isQueueAvailable: vi.fn(async () => true), enqueueOnce: mocks.enqueue } }))
vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-request.service.ts', () => ({ expireDueIndividualPaymentWindows: vi.fn(), expireStaleIndividualRequests: vi.fn(), isLegacyIndividualSession: vi.fn(() => false) }))
vi.mock('../../../../src/modules/zoom/commerce/zoom.commerce-telegram.ts', () => ({ processZoomPaymentLifecycleNotifications: vi.fn() }))
vi.mock('../../../../src/lib/telegram.ts', () => ({ bot: {}, sendOpsTelegramMessage: mocks.ops }))
vi.mock('../../../../src/lib/telegram/messageFormatter.ts', () => ({ sendTelegramMessage: vi.fn() }))
vi.mock('../../../../src/modules/zoom/notifications/zoom.reminders.service.ts', () => ({ enqueueDueReminderWindow: vi.fn(), getCoachReminderUserIds: vi.fn() }))
vi.mock('../../../../src/modules/zoom/urls.ts', () => ({ buildZoomCalendarUrl: () => 'https://example.com/miniapp/zoom-calendar?zoomRole=coach&sessionId=s1' }))
vi.mock('../../../../src/products/ab-system/content/abTest.followups.ts', () => ({ AB_TEST_LIFECYCLE_REMINDERS: {} }))

import { deliverOwnerlessGroupReport, deliverUnfinishedGroupReport, mostRecentPragueReminderWeek, scanUnfinishedGroupReports, selectUnfinishedGroupReports } from '../../../../src/services/scheduler/zoom.ts'

describe('weekly group report selection', () => {
  beforeEach(() => vi.clearAllMocks())
  it('resolves Sunday 21:00 Prague across both DST offsets and recovers the latest due week', () => {
    expect(mostRecentPragueReminderWeek(new Date('2026-03-29T18:59:59Z'))).toBe('2026-03-22')
    expect(mostRecentPragueReminderWeek(new Date('2026-03-29T19:00:00Z'))).toBe('2026-03-29')
    expect(mostRecentPragueReminderWeek(new Date('2026-11-01T20:00:00Z'))).toBe('2026-11-01')
    expect(mostRecentPragueReminderWeek(new Date('2026-11-03T09:00:00Z'))).toBe('2026-11-01')
  })

  it('selects historical unfinished canonical group sessions and keeps ownerless separate', () => {
    const base = { expertId: 'coach', type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice', durationMinutes: 60 }, postSessionReport: null, scheduledAt: new Date('2026-10-26T17:00:00Z') }
    const sessions = [
      { ...base, id: 'ok' }, { ...base, id: 'duplicate', scheduledAt: new Date('2026-10-26T18:00:00Z') },
      { ...base, id: 'cancelled', status: 'CANCELLED', scheduledAt: new Date('2026-10-19T17:00:00Z') },
      { ...base, id: 'completed', status: 'COMPLETED', scheduledAt: new Date('2026-10-12T17:00:00Z') },
      { ...base, id: 'individual', requests: { type: 'individual', durationMinutes: 60 } },
      { ...base, id: 'ownerless', expertId: null, scheduledAt: new Date('2026-10-20T17:00:00Z') },
      { ...base, id: 'future', scheduledAt: new Date('2026-11-09T17:00:00Z') },
    ]
    expect(selectUnfinishedGroupReports(sessions, new Date('2026-11-02T00:00:00Z')).map((s) => s.id)).toEqual(['ok', 'ownerless'])
  })

  it('enqueues a stable business key across concurrent scans and a different key next week', async () => {
    const session = { id: 's1', expertId: 'e1', type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' }, postSessionReport: null, scheduledAt: new Date('2026-10-26T17:00:00Z') }
    mocks.findMany.mockResolvedValue([session, { ...session, id: 'ownerless', expertId: null }])
    mocks.userFindMany.mockResolvedValue([{ id: 'coach' }])
    mocks.enqueue.mockResolvedValue({ id: 'job' })
    await Promise.all([scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z')), scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))])
    expect(mocks.enqueue.mock.calls.map((call) => call[3]).filter((key) => key.includes(':coach:'))).toEqual(['weekly-group-report:coach:s1:2026-11-01', 'weekly-group-report:coach:s1:2026-11-01'])
    expect(mocks.ops).not.toHaveBeenCalled()
    await scanUnfinishedGroupReports(new Date('2026-11-08T20:00:00Z'))
    expect(mocks.enqueue.mock.calls.map((call) => call[3])).toContain('weekly-group-report:coach:s1:2026-11-08')
  })

  it('queries only the two latest practice weeks so old unfinished sessions are not re-reminded', async () => {
    mocks.findMany.mockResolvedValue([])
    await scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))
    expect(mocks.findMany).toHaveBeenCalledWith({ where: { type: 'GROUP', scheduledAt: {
      gte: new Date('2026-10-18T20:00:00Z'),
      lte: new Date('2026-11-01T20:00:00Z'),
    } } })
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })
  it('does not send the current week early during restart before Sunday 21:00 Prague', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'current-week', expertId: 'e1', type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' }, postSessionReport: null, scheduledAt: new Date('2026-10-26T17:00:00Z') }])
    mocks.userFindMany.mockResolvedValue([{ id: 'coach' }])
    await scanUnfinishedGroupReports(new Date('2026-11-01T19:59:59Z'))
    expect(mocks.enqueue).not.toHaveBeenCalled()
  })

  it('enqueues one durable ownerless OPS identity per session and Prague week across repeated scans', async () => {
    const base = { expertId: null, type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' }, postSessionReport: null, scheduledAt: new Date('2026-10-20T17:00:00Z') }
    mocks.findMany.mockResolvedValue([{ ...base, id: 'ownerless-a' }, { ...base, id: 'ownerless-b' }])
    mocks.enqueue.mockResolvedValue({ id: 'durable-job' })
    await Promise.all([scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z')), scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))])
    await scanUnfinishedGroupReports(new Date('2026-11-01T20:00:00Z'))
    const keys = mocks.enqueue.mock.calls.map((call) => call[3])
    expect(keys.filter((key) => key === 'weekly-group-report:ops:ownerless-a:2026-11-01')).toHaveLength(3)
    expect(keys.filter((key) => key === 'weekly-group-report:ops:ownerless-b:2026-11-01')).toHaveLength(3)
    expect(mocks.ops).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
    await scanUnfinishedGroupReports(new Date('2026-11-08T20:00:00Z'))
    expect(mocks.enqueue.mock.calls.map((call) => call[3])).toContain('weekly-group-report:ops:ownerless-a:2026-11-08')
  })

  it('propagates an OPS delivery failure for retry and skips a now-owned session', async () => {
    const session = { id: 'ownerless', expertId: null, type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' }, postSessionReport: null, scheduledAt: new Date('2026-01-01T10:00:00Z') }
    mocks.findUnique.mockResolvedValue(session)
    mocks.ops.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    await expect(deliverOwnerlessGroupReport(session.id)).rejects.toThrow('ownerless_group_report_ops_delivery_failed')
    await expect(deliverOwnerlessGroupReport(session.id)).resolves.toBeUndefined()
    mocks.findUnique.mockResolvedValue({ ...session, expertId: 'new-owner' })
    await deliverOwnerlessGroupReport(session.id)
    expect(mocks.ops).toHaveBeenCalledTimes(2)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('delivers two exact-session actions and surfaces failed transport for worker retry', async () => {
    const session = { id: 's1', expertId: 'e1', topic: 'Практика', type: 'GROUP', status: 'SCHEDULED', requests: { type: 'group_practice' }, postSessionReport: null, scheduledAt: new Date('2026-10-26T17:00:00Z'), attendees: [{ id: 'a' }] }
    mocks.findUnique.mockResolvedValue(session)
    mocks.findMany.mockResolvedValue([session])
    mocks.userFindFirst.mockResolvedValue({ id: 'coach', role: 'EXPERT', activeRole: 'EXPERT' })
    mocks.send.mockResolvedValueOnce([{ userId: 'coach', sent: false }]).mockResolvedValueOnce([{ userId: 'coach', sent: true }])
    const input = { sessionId: 's1', expertId: 'e1', coachId: 'coach' }
    await expect(deliverUnfinishedGroupReport(input)).rejects.toThrow('coach_group_report_delivery_failed')
    await deliverUnfinishedGroupReport(input)
    const options = mocks.send.mock.calls[1][2]
    expect(mocks.send.mock.calls[1][1]).toContain('НЕ ПІДТВЕРДЖЕНО')
    expect(options.replyMarkup.inline_keyboard[0][0].web_app.url).toContain('completion=manual')
    expect(options.replyMarkup.inline_keyboard[1][0].web_app.url).toContain('completion=auto')
    expect(options.replyMarkup.inline_keyboard[1][0].web_app.url).toContain('sessionId=s1')
  })
})
