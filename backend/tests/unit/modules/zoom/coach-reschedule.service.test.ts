import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '@starway/db/prisma-client'

const transaction = vi.fn()
const lock = vi.fn()
const sessionFindUnique = vi.fn()
const sessionFindMany = vi.fn()
const sessionUpdate = vi.fn()
const expertFindUnique = vi.fn()
const requestFindMany = vi.fn()
const overrideFindUnique = vi.fn()
const eventFindUnique = vi.fn()
const eventUpsert = vi.fn()
const rescheduleGroupPracticeNotifications = vi.fn()
const events = new Map<string, { state: string; payload: Record<string, unknown> }>()

vi.mock('../../../../src/db/client.js', () => ({
  prisma: {
    $transaction: (...args: unknown[]) => transaction(...args),
  },
}))

vi.mock('../../../../src/modules/zoom/core/zoom.session.service.js', () => ({
  createFullSession: vi.fn(),
  findCanonicalMondayGroupPractice: vi.fn(),
}))

vi.mock('../../../../src/modules/zoom/notifications/zoom.reminders.service.js', () => ({
  rescheduleGroupPracticeNotifications: (...args: unknown[]) => rescheduleGroupPracticeNotifications(...args),
}))

import { rescheduleCoachManagedSession } from '../../../../src/modules/zoom/booking/zoom.availability.service.js'

const oldScheduledAt = new Date('2030-09-16T14:00:00.000Z')
const targetScheduledAt = new Date('2030-09-23T14:00:00.000Z')
const availability = {
  id: 'coach-monday',
  dayOfWeek: 1,
  hour: 17,
  minute: 0,
  endHour: 20,
  endMinute: 0,
  timezone: 'Europe/Kyiv',
  sessionType: 'individual',
  maxSlots: 1,
  priceCents: 0,
  durationMinutes: 60,
  active: true,
}

const freeSession = {
  id: 'session-1',
  expertId: 'expert-1',
  scheduledAt: oldScheduledAt,
  topic: 'Індивідуальна сесія',
  status: 'SCHEDULED',
  type: 'PRIVATE',
  capacity: 1,
  requests: { type: 'individual', durationMinutes: 60 },
  postSessionReport: null,
  createdAt: new Date('2030-01-01T00:00:00.000Z'),
  updatedAt: new Date('2030-01-01T00:00:00.000Z'),
  attendees: [],
  commerceRequests: [],
  swapRequestsFrom: [],
}

const bookedGroupPractice = {
  ...freeSession,
  id: 'group-practice-1',
  topic: 'ФОКУС · Zoom-практика',
  type: 'GROUP',
  capacity: 50,
  requests: {
    type: 'group_practice',
    durationMinutes: 60,
    zoomLink: 'https://zoom.example/group-practice',
  },
  attendees: [
    { id: 'attendee-1', userId: 'user-1', attended: false, goalText: 'Моє питання' },
    { id: 'attendee-2', userId: 'user-2', attended: false, goalText: null },
  ],
}

const paidIndividualBooking = {
  ...freeSession,
  id: 'individual-paid-1',
  requests: {
    type: 'individual',
    durationMinutes: 60,
    zoomLink: 'https://zoom.example/individual',
  },
  attendees: [{
    id: 'attendee-1',
    userId: 'user-1',
    attended: false,
    question: 'Моє питання',
  }],
  commerceRequests: [{
    id: 'request-1',
    status: 'PAID',
    checkoutOrderReference: 'zoom_commerce_individual_request-1',
    paymentStatus: 'PAID',
  }],
}

describe('rescheduleCoachManagedSession', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    expertFindUnique.mockResolvedValue({ zoomAvailability: [availability] })
    overrideFindUnique.mockResolvedValue(null)
    sessionFindUnique.mockResolvedValue(freeSession)
    sessionFindMany.mockResolvedValue([])
    requestFindMany.mockResolvedValue([])
    events.clear()
    eventFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => events.get(where.id) ?? null)
    eventUpsert.mockImplementation(async ({ where, create }: { where: { id: string }; create: { state: string; payload: Record<string, unknown> } }) => {
      const existing = events.get(where.id)
      if (existing) return existing
      const event = { state: create.state, payload: create.payload }
      events.set(where.id, event)
      return event
    })
    rescheduleGroupPracticeNotifications.mockResolvedValue(undefined)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date } }) => ({
      ...freeSession,
      scheduledAt: data.scheduledAt,
    }))
    transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback({
      $executeRaw: (...args: unknown[]) => lock(...args),
      $queryRaw: (...args: unknown[]) => lock(...args),
      expert: { findUnique: (...args: unknown[]) => expertFindUnique(...args) },
      zoomSession: {
        findUnique: (...args: unknown[]) => sessionFindUnique(...args),
        findMany: (...args: unknown[]) => sessionFindMany(...args),
        update: (...args: unknown[]) => sessionUpdate(...args),
      },
      zoomCommerceRequest: { findMany: (...args: unknown[]) => requestFindMany(...args) },
      zoomAvailabilityOverride: { findUnique: (...args: unknown[]) => overrideFindUnique(...args) },
      event: {
        findUnique: (...args: unknown[]) => eventFindUnique(...args),
        upsert: (...args: unknown[]) => eventUpsert(...args),
      },
    }))
  })

  it('moves an authorized, free Individual slot only after the canonical availability check', async () => {
    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: targetScheduledAt,
      occurrenceId: 'free-slot-occurrence',
    })).resolves.toMatchObject({
      idempotent: false,
      session: { id: freeSession.id, scheduledAt: targetScheduledAt },
    })

    expect(lock).toHaveBeenCalled()
    expect(sessionUpdate).toHaveBeenCalledWith({
      where: { id: freeSession.id },
      data: expect.objectContaining({ scheduledAt: targetScheduledAt }),
    })
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
    expect(eventUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        id: 'zoom-group-practice-rescheduled:free-slot-occurrence',
        payload: expect.objectContaining({ occurrenceId: 'free-slot-occurrence' }),
      }),
    }))
    expect(sessionUpdate.mock.calls[0][0].data.requests).toMatchObject({
      rescheduleHistory: [expect.objectContaining({ occurrenceId: 'free-slot-occurrence' })],
    })
  })

  it('moves a booked PAID Individual in place without changing its attendee, question, Zoom details, or commerce payment', async () => {
    sessionFindUnique.mockResolvedValue(paidIndividualBooking)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date } }) => ({
      ...paidIndividualBooking,
      scheduledAt: data.scheduledAt,
    }))

    await expect(rescheduleCoachManagedSession({
      sessionId: paidIndividualBooking.id,
      expertId: paidIndividualBooking.expertId,
      scheduledAt: targetScheduledAt,
    })).resolves.toMatchObject({
      idempotent: false,
      session: {
        id: paidIndividualBooking.id,
        status: 'SCHEDULED',
        scheduledAt: targetScheduledAt,
        requests: expect.objectContaining({
          zoomLink: 'https://zoom.example/individual',
          durationMinutes: 60,
        }),
      },
    })

    expect(sessionUpdate).toHaveBeenCalledWith({
      where: { id: paidIndividualBooking.id },
      data: expect.objectContaining({ scheduledAt: targetScheduledAt }),
    })
    expect(paidIndividualBooking.attendees).toEqual([expect.objectContaining({
      id: 'attendee-1', userId: 'user-1', question: 'Моє питання', attended: false,
    })])
    expect(paidIndividualBooking.commerceRequests).toEqual([expect.objectContaining({
      id: 'request-1',
      checkoutOrderReference: 'zoom_commerce_individual_request-1',
      paymentStatus: 'PAID',
    })])
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledWith(expect.objectContaining({
      attendeeUserIds: ['user-1'],
      occurrenceId: expect.any(String),
      session: expect.objectContaining({ id: paidIndividualBooking.id, scheduledAt: targetScheduledAt }),
    }))
    expect(eventUpsert).toHaveBeenCalledTimes(1)
  })

  it('keeps an active pending-payment Individual immutable because its lifecycle is not SCHEDULED', async () => {
    sessionFindUnique.mockResolvedValue({
      ...paidIndividualBooking,
      commerceRequests: [{
        id: 'request-pending',
        status: 'APPROVED_PENDING_PAYMENT',
        checkoutOrderReference: 'zoom_commerce_individual_request-pending',
        paymentDeadline: new Date('2030-09-16T15:00:00.000Z'),
      }],
    })

    await expect(rescheduleCoachManagedSession({
      sessionId: paidIndividualBooking.id,
      expertId: paidIndividualBooking.expertId,
      scheduledAt: targetScheduledAt,
    })).rejects.toThrow('RESCHEDULE_COMMERCE_LOCKED')

    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
  })

  it.each(['REJECTED', 'EXPIRED', 'CANCELLED'])('rejects a terminal %s Individual without side effects', async (status) => {
    sessionFindUnique.mockResolvedValue({
      ...paidIndividualBooking,
      commerceRequests: [{ id: `request-${status}`, status }],
    })

    await expect(rescheduleCoachManagedSession({
      sessionId: paidIndividualBooking.id,
      expertId: paidIndividualBooking.expertId,
      scheduledAt: targetScheduledAt,
    })).rejects.toThrow('RESCHEDULE_COMMERCE_LOCKED')

    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
  })

  it('moves a future Group Practice in place without losing its attendee records', async () => {
    sessionFindUnique.mockResolvedValue(bookedGroupPractice)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date; requests?: unknown } }) => ({
      ...bookedGroupPractice,
      scheduledAt: data.scheduledAt,
      requests: data.requests ?? bookedGroupPractice.requests,
    }))

    await expect(rescheduleCoachManagedSession({
      sessionId: bookedGroupPractice.id,
      expertId: bookedGroupPractice.expertId,
      scheduledAt: targetScheduledAt,
    })).resolves.toMatchObject({
      idempotent: false,
      session: {
        id: bookedGroupPractice.id,
        scheduledAt: targetScheduledAt,
        requests: expect.objectContaining({
          type: 'group_practice',
          zoomLink: 'https://zoom.example/group-practice',
          previousScheduledAt: oldScheduledAt.toISOString(),
        }),
      },
    })

    expect(sessionUpdate).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: bookedGroupPractice.id },
      data: expect.objectContaining({ scheduledAt: targetScheduledAt }),
    }))
    expect(eventUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        type: 'ZOOM_GROUP_PRACTICE_RESCHEDULED',
        payload: expect.objectContaining({
          sessionId: bookedGroupPractice.id,
          attendeesCount: 2,
        }),
      }),
    }))
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledWith(expect.objectContaining({
      attendeeUserIds: ['user-1', 'user-2'],
      oldScheduledAt,
      session: expect.objectContaining({ id: bookedGroupPractice.id, scheduledAt: targetScheduledAt }),
    }))
  })

  it('gives each Group Practice reschedule occurrence its own Event identity across A → B → A → B', async () => {
    let current = { ...bookedGroupPractice, requests: { ...bookedGroupPractice.requests } }
    sessionFindUnique.mockImplementation(async () => current)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date; requests: unknown } }) => {
      current = { ...current, scheduledAt: data.scheduledAt, requests: data.requests }
      return current
    })

    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'occurrence-1',
    })
    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: oldScheduledAt, occurrenceId: 'occurrence-2',
    })
    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'occurrence-3',
    })

    const eventIds = eventUpsert.mock.calls.map(([{ create }]) => create.id)
    expect(eventIds).toEqual([
      'zoom-group-practice-rescheduled:occurrence-1',
      'zoom-group-practice-rescheduled:occurrence-2',
      'zoom-group-practice-rescheduled:occurrence-3',
    ])
    expect((current.requests as { rescheduleHistory: Array<{ occurrenceId: string }> }).rescheduleHistory)
      .toEqual([
        expect.objectContaining({ occurrenceId: 'occurrence-1' }),
        expect.objectContaining({ occurrenceId: 'occurrence-2' }),
        expect.objectContaining({ occurrenceId: 'occurrence-3' }),
      ])
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(3)
    expect(rescheduleGroupPracticeNotifications.mock.calls.map(([input]) => input.occurrenceId))
      .toEqual(['occurrence-1', 'occurrence-2', 'occurrence-3'])
  })

  it('keeps a booked PAID Individual intact across A → B → A while recording each occurrence and announcement', async () => {
    let current = { ...paidIndividualBooking, requests: { ...paidIndividualBooking.requests } }
    sessionFindUnique.mockImplementation(async () => current)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date; requests: unknown } }) => {
      current = { ...current, scheduledAt: data.scheduledAt, requests: data.requests }
      return current
    })

    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'individual-occurrence-1',
    })
    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: oldScheduledAt, occurrenceId: 'individual-occurrence-2',
    })

    expect(current).toMatchObject({
      id: paidIndividualBooking.id,
      scheduledAt: oldScheduledAt,
      attendees: [expect.objectContaining({ userId: 'user-1', question: 'Моє питання' })],
      commerceRequests: [expect.objectContaining({ id: 'request-1', status: 'PAID' })],
      requests: expect.objectContaining({ zoomLink: 'https://zoom.example/individual' }),
    })
    expect((current.requests as { rescheduleHistory: Array<{ occurrenceId: string }> }).rescheduleHistory)
      .toEqual([
        expect.objectContaining({ occurrenceId: 'individual-occurrence-1' }),
        expect.objectContaining({ occurrenceId: 'individual-occurrence-2' }),
      ])
    expect(eventUpsert).toHaveBeenCalledTimes(2)
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(2)
    expect(rescheduleGroupPracticeNotifications.mock.calls.map(([input]) => input.isIndividual)).toEqual([true, true])
  })

  it('replays the same occurrence exactly once without another session update, Event, history, or jobs', async () => {
    let current = { ...bookedGroupPractice, requests: { ...bookedGroupPractice.requests } }
    sessionFindUnique.mockImplementation(async () => current)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date; requests: unknown } }) => {
      current = { ...current, scheduledAt: data.scheduledAt, requests: data.requests }
      return current
    })

    await expect(rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'replay-occurrence',
    })).resolves.toMatchObject({ idempotent: false, occurrenceId: 'replay-occurrence' })
    await expect(rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'replay-occurrence',
    })).resolves.toMatchObject({ idempotent: true, occurrenceId: 'replay-occurrence' })

    expect(sessionUpdate).toHaveBeenCalledTimes(1)
    expect(eventUpsert).toHaveBeenCalledTimes(1)
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(1)
    expect((current.requests as { rescheduleHistory: unknown[] }).rescheduleHistory).toHaveLength(1)
  })

  it('rejects one occurrenceId with a different target before every side effect', async () => {
    let current = { ...bookedGroupPractice, requests: { ...bookedGroupPractice.requests } }
    sessionFindUnique.mockImplementation(async () => current)
    sessionUpdate.mockImplementation(async ({ data }: { data: { scheduledAt: Date; requests: unknown } }) => {
      current = { ...current, scheduledAt: data.scheduledAt, requests: data.requests }
      return current
    })

    await rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: targetScheduledAt, occurrenceId: 'conflict-occurrence',
    })
    await expect(rescheduleCoachManagedSession({
      sessionId: current.id, expertId: current.expertId, scheduledAt: oldScheduledAt, occurrenceId: 'conflict-occurrence',
    })).rejects.toThrow('RESCHEDULE_OCCURRENCE_CONFLICT')

    expect(sessionUpdate).toHaveBeenCalledTimes(1)
    expect(eventUpsert).toHaveBeenCalledTimes(1)
    expect(rescheduleGroupPracticeNotifications).toHaveBeenCalledTimes(1)
    expect((current.requests as { rescheduleHistory: unknown[] }).rescheduleHistory).toHaveLength(1)
  })

  it('rejects moving a past scheduled Group Practice without side effects', async () => {
    sessionFindUnique.mockResolvedValue({ ...bookedGroupPractice, scheduledAt: new Date('2020-01-01T00:00:00Z') })
    await expect(rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: targetScheduledAt })).rejects.toThrow('RESCHEDULE_SESSION_IMMUTABLE')
    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
  })

  it.each(['CANCELLED', 'COMPLETED'])('rejects a %s Group Practice without side effects', async (status) => {
    sessionFindUnique.mockResolvedValue({ ...bookedGroupPractice, status })
    await expect(rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: targetScheduledAt })).rejects.toThrow('RESCHEDULE_SESSION_IMMUTABLE')
    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
  })

  it.each([
    ['outside working hours', '2030-09-23T13:00:00.000Z'],
    ['partially outside working hours', '2030-09-23T16:30:00.000Z'],
  ])('rejects a Group Practice %s without side effects', async (_label, scheduledAt) => {
    sessionFindUnique.mockResolvedValue(bookedGroupPractice)
    await expect(rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: new Date(scheduledAt) })).rejects.toThrow('RESCHEDULE_OUTSIDE_AVAILABILITY')
    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
  })

  it('rechecks a changed availability override at Group Practice confirmation', async () => {
    sessionFindUnique.mockResolvedValue(bookedGroupPractice)
    overrideFindUnique.mockResolvedValue({ windows: [] })
    await expect(rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: targetScheduledAt })).rejects.toThrow('RESCHEDULE_OUTSIDE_AVAILABILITY')
    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(eventUpsert).not.toHaveBeenCalled()
    expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  })

  it('accepts an active group working window using its full Kyiv interval', async () => {
    sessionFindUnique.mockResolvedValue(bookedGroupPractice)
    expertFindUnique.mockResolvedValue({ zoomAvailability: [{ ...availability, sessionType: 'group_practice' }] })
    await expect(rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: targetScheduledAt })).resolves.toMatchObject({ idempotent: false })
  })

  it.each([
    ['full overlap', 0, 60, true],
    ['partial overlap', -30, 60, true],
    ['adjacent interval', -60, 60, false],
  ])('checks group practice %s at confirmation', async (_name, offset, duration, blocked) => {
    sessionFindUnique.mockResolvedValue(bookedGroupPractice)
    sessionFindMany.mockResolvedValue([{ scheduledAt: new Date(targetScheduledAt.getTime() + offset * 60_000), requests: { durationMinutes: duration } }])
    const result = rescheduleCoachManagedSession({ sessionId: bookedGroupPractice.id, expertId: bookedGroupPractice.expertId, scheduledAt: targetScheduledAt })
    if (blocked) {
      await expect(result).rejects.toThrow('RESCHEDULE_TARGET_UNAVAILABLE')
      expect(sessionUpdate).not.toHaveBeenCalled()
      expect(eventUpsert).not.toHaveBeenCalled()
      expect(rescheduleGroupPracticeNotifications).not.toHaveBeenCalled()
    } else {
      await expect(result).resolves.toMatchObject({ idempotent: false })
    }
  })

  it.each([
    ['a different coach', { ...freeSession, expertId: 'expert-2' }, 'RESCHEDULE_FORBIDDEN'],
    ['a cancelled session', { ...freeSession, status: 'CANCELLED' }, 'RESCHEDULE_SESSION_IMMUTABLE'],
    ['a completed session', { ...freeSession, status: 'COMPLETED' }, 'RESCHEDULE_SESSION_IMMUTABLE'],
    ['attendance history', { ...freeSession, attendees: [{ id: 'attendance-1', attended: true }] }, 'RESCHEDULE_ATTENDEES_LOCKED'],
    ['an active request', { ...freeSession, commerceRequests: [{ id: 'request-1', status: 'REQUESTED' }] }, 'RESCHEDULE_COMMERCE_LOCKED'],
    ['pending payment', { ...freeSession, commerceRequests: [{ id: 'request-1', status: 'APPROVED_PENDING_PAYMENT' }] }, 'RESCHEDULE_COMMERCE_LOCKED'],
  ])('rejects %s without mutating it', async (_label, session, error) => {
    sessionFindUnique.mockResolvedValue(session)

    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: targetScheduledAt,
    })).rejects.toThrow(error)
    expect(sessionUpdate).not.toHaveBeenCalled()
  })

  it('rejects a target outside the effective availability or overlapping another commitment', async () => {
    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: new Date('2030-09-23T13:00:00.000Z'),
    })).rejects.toThrow('RESCHEDULE_TARGET_UNAVAILABLE')

    sessionFindMany.mockResolvedValue([{ id: 'busy', scheduledAt: targetScheduledAt, requests: { type: 'group_practice', durationMinutes: 60 }, type: 'GROUP', commerceRequests: [] }])
    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: targetScheduledAt,
    })).rejects.toThrow('RESCHEDULE_TARGET_UNAVAILABLE')
    expect(sessionUpdate).not.toHaveBeenCalled()
  })

  it('treats a repeated completed command as idempotent and creates no side effect', async () => {
    sessionFindUnique.mockResolvedValue({ ...freeSession, scheduledAt: targetScheduledAt })

    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: targetScheduledAt,
    })).resolves.toMatchObject({ idempotent: true })
    expect(sessionUpdate).not.toHaveBeenCalled()
    expect(sessionFindMany).not.toHaveBeenCalled()
  })

  it('returns a rollback-safe conflict when PostgreSQL rejects a concurrent serializable write', async () => {
    transaction.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError(
      'serialization failure',
      { code: 'P2034', clientVersion: '5.22.0' },
    ))

    await expect(rescheduleCoachManagedSession({
      sessionId: freeSession.id,
      expertId: freeSession.expertId,
      scheduledAt: targetScheduledAt,
    })).rejects.toThrow('RESCHEDULE_CONCURRENT_MODIFICATION')
    expect(sessionUpdate).not.toHaveBeenCalled()
  })
})
