import { expect, it, vi } from 'vitest'

const findMany = vi.hoisted(() => vi.fn().mockResolvedValue([]))
vi.mock('@/db/client.js', () => ({ prisma: { zoomSession: { findMany } } }))

import { getCalendarSessions } from '@/modules/zoom/calendar/zoom.calendar.service.ts'

const range = { from: new Date('2026-12-28'), to: new Date('2027-01-03'), role: 'coach' as const, userId: 'u', expertId: 'own' }

it('shows a super admin the individual requests of every coach, and a coach only their own', async () => {
  await getCalendarSessions({ ...range, includeAllIndividualRequests: true })
  expect(findMany.mock.calls[0]![0].where.OR).toEqual([
    { expertId: 'own' }, { commerceRequests: { some: { kind: 'INDIVIDUAL' } } },
  ])
  await getCalendarSessions(range)
  expect(findMany.mock.calls[1]![0].where).toMatchObject({ expertId: 'own' })
  expect(findMany.mock.calls[1]![0].where.OR).toBeUndefined()
})
