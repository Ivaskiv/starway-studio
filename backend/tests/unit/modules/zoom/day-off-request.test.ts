import { beforeEach, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  request: null as any, proposal: null as any, sessions: [] as any[], override: null as any,
  sent: vi.fn(), approve: vi.fn(), notify: vi.fn(), moved: vi.fn(),
}))
const working = [6, 0, 1, 2].map(dayOfWeek => ({
  id: `d${dayOfWeek}`, dayOfWeek, hour: 9, minute: 0, endHour: 20, endMinute: 0, timezone: 'Europe/Kyiv',
  sessionType: 'individual', maxSlots: 1, priceCents: 0, durationMinutes: 60, active: true,
}))
vi.mock('@/db/client.js', () => {
  const prisma: any = {
    expert: { findUnique: async () => ({ zoomAvailability: working }) },
    zoomAvailabilityOverride: { findUnique: async () => db.override, findMany: async () => [] },
    zoomSession: { findMany: async () => db.sessions, update: async (args: any) => db.moved(args) },
    zoomCommerceRequest: {
      findUnique: async () => db.request, findMany: async () => [db.request],
      update: async ({ data }: any) => Object.assign(db.request, data),
    },
    event: {
      findUnique: async () => db.proposal,
      upsert: async ({ create }: any) => { db.proposal = create },
      update: async ({ data }: any) => Object.assign(db.proposal, data),
    },
    $queryRaw: async () => [], $executeRaw: async () => 1,
  }
  prisma.$transaction = async (run: any) => run(prisma)
  return { prisma }
})
vi.mock('@/lib/telegram.js', () => ({ sendUserTelegramMessage: db.sent }))
vi.mock('@/modules/zoom/commerce/zoom.commerce-request.service.js', () => ({ approveRequest: db.approve }))
vi.mock('@/modules/zoom/private/zoom.private-booking.service.js', () => ({ notifyAssignedPrivateSession: db.notify }))

import { getIndividualAvailabilityForDate, isCoachDayOff } from '@/modules/zoom/booking/zoom.availability.service.ts'
import { findWorkingDayOptions, handleDayProposalCallback, proposeWorkingDay } from '@/modules/zoom/commerce/zoom.day-proposal.ts'

const WED_15 = '2027-01-06T13:00:00.000Z'
const ctx = () => ({
  callbackQuery: { data: 'zprop:a:r1' }, answerCbQuery: vi.fn(), editMessageReplyMarkup: vi.fn().mockResolvedValue(true),
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-04T08:00:00Z') })
  vi.clearAllMocks()
  db.sent.mockResolvedValue(true)
  db.approve.mockResolvedValue({ request: { zoomSessionId: 's1' }, checkoutUrl: 'https://pay' })
  db.proposal = null; db.sessions = []; db.override = null
  db.request = {
    id: 'r1', expertId: 'e', requesterUserId: 'u', zoomSessionId: 's1', status: 'REQUESTED', approvedAt: null,
    scheduledAt: new Date(WED_15), requester: { telegramChatId: '42', telegramLinks: [] },
  }
})

it('opens a day off only on request and keeps busy hours closed', async () => {
  expect(await getIndividualAvailabilityForDate({ expertId: 'e', date: '2027-01-06' })).toEqual([])
  const slots = await getIndividualAvailabilityForDate({ expertId: 'e', date: '2027-01-06', includeDaysOff: true })
  expect(slots.every(slot => slot.dayOff)).toBe(true)
  const at = (time: string) => slots.find(slot => slot.scheduledAt === `2027-01-06T${time}:00.000Z`)?.available
  // The pending 15:00–16:00 request blocks every start that would overlap it.
  expect([at('12:00'), at('12:15'), at('13:00'), at('13:45'), at('14:00')]).toEqual([true, false, false, false, true])
  expect(await isCoachDayOff('e', new Date(WED_15))).toBe(true)
  expect(await isCoachDayOff('e', new Date('2027-01-05T13:00:00Z'))).toBe(false)
})

it('keeps a date the coach closed on purpose fully closed', async () => {
  db.override = { windows: [] }
  expect(await getIndividualAvailabilityForDate({ expertId: 'e', date: '2027-01-06', includeDaysOff: true })).toEqual([])
})

it('offers only working days at the same Kyiv time', async () => {
  const options = (await findWorkingDayOptions('r1')).map(option => option.toISOString())
  expect(options).toEqual(['2027-01-04T13:00:00.000Z', '2027-01-05T13:00:00.000Z', '2027-01-09T13:00:00.000Z'])
})

it('moves the request once the client agrees and sends the payment', async () => {
  await proposeWorkingDay('r1', '2027-01-09')
  const [, text, options] = db.sent.mock.calls[0]!
  expect(text).toContain('Коуч пропонує інший день')
  expect(JSON.stringify(options)).toContain('change=r1')

  await handleDayProposalCallback(ctx() as never, 'u')
  expect(db.request.scheduledAt.toISOString()).toBe('2027-01-09T13:00:00.000Z')
  expect(db.notify).toHaveBeenCalledWith(expect.objectContaining({ checkoutUrl: 'https://pay' }))
})

it('ignores someone else and a request that is no longer open', async () => {
  await proposeWorkingDay('r1', '2027-01-09')
  await handleDayProposalCallback(ctx() as never, 'stranger')
  db.request.status = 'CANCELLED'
  await handleDayProposalCallback(ctx() as never, 'u')
  expect(db.approve).not.toHaveBeenCalled()
  expect(db.request.scheduledAt.toISOString()).toBe(WED_15)
})
