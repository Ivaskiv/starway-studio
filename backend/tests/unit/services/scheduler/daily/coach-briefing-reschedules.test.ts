import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockEventFindMany = vi.fn()
const mockZoomSessionFindMany = vi.fn()
const mockCount = vi.fn()
const mockUserFindMany = vi.fn()
const mockCheckoutFindMany = vi.fn()

vi.mock('../../../../../src/db/client.ts', () => ({
  prisma: {
    event: { findMany: (...args: unknown[]) => mockEventFindMany(...args) },
    zoomSession: { findMany: (...args: unknown[]) => mockZoomSessionFindMany(...args) },
    funnelLead: { count: (...args: unknown[]) => mockCount(...args) },
    user: {
      count: (...args: unknown[]) => mockCount(...args),
      findMany: (...args: unknown[]) => mockUserFindMany(...args),
    },
    checkoutSession: { findMany: (...args: unknown[]) => mockCheckoutFindMany(...args) },
    subscription: { count: (...args: unknown[]) => mockCount(...args) },
  },
}))

vi.mock('../../../../../src/modules/analytics/service.ts', () => ({
  getCanonicalRevenueMetrics: vi.fn(async () => ({
    revenueByCurrency: [], revenueByProduct: [], revenueCents: 0, paidUsers: 0,
    paidUsersByProduct: [], paymentCount: 0, renewals: 0, mrrCents: 0, arpuCents: 0,
  })),
}))

vi.mock('../../../../../src/services/scheduler/daily-briefing.ai.ts', () => ({
  generateAiBriefingInsights: vi.fn(async () => null),
}))

import { loadDailyCoachBriefingData } from '../../../../../src/services/scheduler/daily/coach/data.ts'
import { buildCoachDailyBriefingText } from '../../../../../src/services/scheduler/daily/coach/report.ts'

type SessionInput = {
  id: string
  scheduledAt: Date
  topic?: string
  status?: string
  type?: string
  attendees?: Array<{ user?: { firstName?: string | null; lastName?: string | null; email?: string | null } }>
  commerceRequests?: Array<{ requester?: { firstName?: string | null; lastName?: string | null; email?: string | null } }>
}

function session(input: SessionInput) {
  return {
    topic: 'Фокус', status: 'SCHEDULED', type: 'INDIVIDUAL', attendees: [], commerceRequests: [],
    ...input,
  }
}

function event(sessionId: string, oldScheduledAt: string, newScheduledAt: string, createdAt = '2026-06-15T04:00:00.000Z') {
  return {
    id: `zoom-group-practice-rescheduled:${sessionId}:${createdAt}`,
    createdAt: new Date(createdAt),
    payload: { sessionId, oldScheduledAt, newScheduledAt },
  }
}

async function load(sessions: ReturnType<typeof session>[], events: ReturnType<typeof event>[], now = new Date('2026-06-15T05:00:00.000Z')) {
  mockZoomSessionFindMany.mockResolvedValue(sessions)
  mockEventFindMany.mockResolvedValue(events)
  return loadDailyCoachBriefingData(now)
}

describe('daily coach briefing reschedules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCount.mockResolvedValue(0)
    mockUserFindMany.mockResolvedValue([])
    mockCheckoutFindMany.mockResolvedValue([])
  })

  it('includes a successfully rescheduled later-today session at 08:00 Kyiv and uses the requester name', async () => {
    const current = '2026-06-15T15:00:00.000Z'
    const snapshot = await load([
      session({ id: 'individual', scheduledAt: new Date(current), topic: 'Тема', commerceRequests: [{ requester: { firstName: 'Ірина', lastName: 'Коваль' } }] }),
    ], [event('individual', '2026-06-14T15:00:00.000Z', current)])

    expect(snapshot.rescheduledSessions).toEqual([expect.objectContaining({
      id: 'individual', displayName: 'Ірина Коваль', previousScheduledAt: new Date('2026-06-14T15:00:00.000Z'),
    })])
    expect(mockZoomSessionFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ scheduledAt: { gte: new Date('2026-06-14T21:00:00.000Z'), lt: new Date('2026-06-15T21:00:00.000Z') } }),
    }))
  })

  it('excludes yesterday, tomorrow, and the next-day boundary while including the Kyiv start-of-day', async () => {
    const snapshot = await load([
      session({ id: 'yesterday', scheduledAt: new Date('2026-06-14T20:59:59.999Z') }),
      session({ id: 'start', scheduledAt: new Date('2026-06-14T21:00:00.000Z') }),
      session({ id: 'boundary', scheduledAt: new Date('2026-06-15T21:00:00.000Z') }),
      session({ id: 'tomorrow', scheduledAt: new Date('2026-06-16T12:00:00.000Z') }),
    ], [
      event('yesterday', '2026-06-13T20:00:00.000Z', '2026-06-14T20:59:59.999Z'),
      event('start', '2026-06-13T20:00:00.000Z', '2026-06-14T21:00:00.000Z'),
      event('boundary', '2026-06-14T20:00:00.000Z', '2026-06-15T21:00:00.000Z'),
      event('tomorrow', '2026-06-15T20:00:00.000Z', '2026-06-16T12:00:00.000Z'),
    ])

    expect(snapshot.rescheduledSessions.map((row) => row.id)).toEqual(['start'])
  })

  it('uses real Europe/Kyiv boundaries across DST', async () => {
    const snapshot = await load([
      session({ id: 'start', scheduledAt: new Date('2026-03-28T22:00:00.000Z') }),
      session({ id: 'end', scheduledAt: new Date('2026-03-29T21:00:00.000Z') }),
    ], [
      event('start', '2026-03-27T22:00:00.000Z', '2026-03-28T22:00:00.000Z'),
      event('end', '2026-03-28T21:00:00.000Z', '2026-03-29T21:00:00.000Z'),
    ], new Date('2026-03-29T06:00:00.000Z'))

    expect(snapshot.rescheduledSessions.map((row) => row.id)).toEqual(['start'])
    expect(mockZoomSessionFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ scheduledAt: { gte: new Date('2026-03-28T22:00:00.000Z'), lt: new Date('2026-03-29T21:00:00.000Z') } }),
    }))
  })

  it('does not treat pending, expired, or cancelled confirmations as committed reschedules', async () => {
    const snapshot = await load([session({ id: 'unconfirmed', scheduledAt: new Date('2026-06-15T15:00:00.000Z') })], [])

    expect(snapshot.rescheduledSessions).toEqual([])
    expect(mockEventFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { type: 'ZOOM_GROUP_PRACTICE_RESCHEDULED', state: 'COMPLETED' },
    }))
  })

  it('uses only the latest committed event for repeated A-to-B-to-A reschedules and excludes cancelled sessions', async () => {
    const current = '2026-06-15T15:00:00.000Z'
    const snapshot = await load([
      session({ id: 'repeated', scheduledAt: new Date(current) }),
      session({ id: 'cancelled', scheduledAt: new Date(current), status: 'CANCELLED' }),
    ], [
      event('repeated', '2026-06-14T15:00:00.000Z', current, '2026-06-15T04:00:00.000Z'),
      event('repeated', current, '2026-06-14T15:00:00.000Z', '2026-06-14T04:00:00.000Z'),
      event('cancelled', '2026-06-14T15:00:00.000Z', current),
    ])

    expect(snapshot.rescheduledSessions).toEqual([expect.objectContaining({ id: 'repeated', previousScheduledAt: new Date('2026-06-14T15:00:00.000Z') })])
  })

  it('uses group practice title and canonical participant count rather than an arbitrary attendee', async () => {
    const current = '2026-06-15T15:00:00.000Z'
    const snapshot = await load([
      session({ id: 'group', scheduledAt: new Date(current), type: 'GROUP', topic: 'Практика Фокус', attendees: [{ user: { firstName: 'Не', lastName: 'показувати' } }, { user: { firstName: 'Інша' } }] }),
    ], [event('group', '2026-06-14T15:00:00.000Z', current)])

    expect(snapshot.rescheduledSessions).toEqual([expect.objectContaining({
      displayName: 'Групова практика (2 учасники)', topic: 'Практика Фокус',
    })])
  })

  it('escapes reschedule fields, omits an empty section, and preserves existing report sections', async () => {
    const snapshot = await load([
      session({ id: 'escaped', scheduledAt: new Date('2026-06-15T15:00:00.000Z'), topic: '<b>Тема &</b>', commerceRequests: [{ requester: { firstName: '<Іра>', lastName: '&' } }] }),
    ], [event('escaped', '2026-06-14T15:00:00.000Z', '2026-06-15T15:00:00.000Z')])
    const text = await buildCoachDailyBriefingText(snapshot)

    expect(text).toContain('Перенесені сесії (1)')
    expect(text).toContain('&lt;Іра&gt; &amp;')
    expect(text).toContain('&lt;b&gt;Тема &amp;&lt;/b&gt;')
    expect(text).toContain('1) <b>Funnel Overview</b>')
    expect(text).toContain('6) <b>Coach Prompt</b>')

    const withoutReschedules = await buildCoachDailyBriefingText({ ...snapshot, rescheduledSessions: [], rescheduledSessionsCount: 0 })
    expect(withoutReschedules).not.toContain('Перенесені сесії')
  })
})
