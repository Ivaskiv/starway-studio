import type { Context } from 'telegraf'
import { prisma } from '../../../db/client.js'
import { sendUserTelegramMessage } from '../../../lib/telegram.js'
import { blockquote, bold } from '../../../lib/telegram/html.js'
import { getIndividualAvailabilityForDate, getIndividualAvailabilityForScheduledAt, INDIVIDUAL_DURATION_MINUTES } from '../booking/zoom.availability.service.js'
import { getKyivDateKey } from '../shared/zoom.session-selection.js'
import { KYIV_TIME_ZONE } from '../shared/zoom.time.utils.js'
import { buildZoomCalendarUrl } from '../urls.js'
import { approveRequest } from './zoom.commerce-request.service.js'

/**
 * A request for the coach's day off: the coach may offer a working day at the same time,
 * and the client accepts it or changes everything in the calendar.
 */
export const DAY_PROPOSAL_ACCEPT_PREFIX = 'zprop:a:'
const DAY_MS = 86_400_000
const SEARCH_DAYS = 14
const OPTIONS_LIMIT = 3
const MIN_NOTICE_MS = 2 * 60 * 60 * 1000

const proposalId = (requestId: string) => `zoom-day-proposal:${requestId}`

const clock = (value: Date) => value.toLocaleTimeString('uk-UA', {
  timeZone: KYIV_TIME_ZONE, hour: '2-digit', minute: '2-digit',
})
export const formatProposalDay = (value: Date) => value.toLocaleDateString('uk-UA', {
  timeZone: KYIV_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long',
})
const formatProposalTime = (value: Date) =>
  `${clock(value)}–${clock(new Date(value.getTime() + INDIVIDUAL_DURATION_MINUTES * 60_000))} за Києвом`

/** The nearest free working days at the very same Kyiv time, earliest first. */
export async function findWorkingDayOptions(requestId: string, now = new Date()): Promise<Date[]> {
  const request = await prisma.zoomCommerceRequest.findUnique({ where: { id: requestId } })
  if (!request || request.status !== 'REQUESTED') return []

  const noon = new Date(`${getKyivDateKey(request.scheduledAt)}T12:00:00.000Z`).getTime()
  const time = clock(request.scheduledAt)
  const options: Date[] = []
  for (let distance = 1; distance <= SEARCH_DAYS && options.length < OPTIONS_LIMIT; distance += 1) {
    for (const offset of [distance, -distance]) {
      const day = new Date(noon + offset * DAY_MS)
      if (options.length >= OPTIONS_LIMIT || day.getTime() + DAY_MS < now.getTime()) continue
      const candidates = await getIndividualAvailabilityForDate({
        expertId: request.expertId, date: getKyivDateKey(day), excludeCommerceRequestId: request.id,
      })
      const match = candidates.find(item => item.available && clock(new Date(item.scheduledAt)) === time)
      if (match && new Date(match.scheduledAt).getTime() > now.getTime() + MIN_NOTICE_MS) {
        options.push(new Date(match.scheduledAt))
      }
    }
  }
  return options.sort((left, right) => left.getTime() - right.getTime())
}

/** Stores the coach's offer and sends it to the client. Returns null when the day is no longer free. */
export async function proposeWorkingDay(requestId: string, dateKey: string): Promise<Date | null> {
  const proposed = (await findWorkingDayOptions(requestId)).find(option => getKyivDateKey(option) === dateKey)
  const request = await prisma.zoomCommerceRequest.findUnique({
    where: { id: requestId },
    include: { requester: { select: { telegramChatId: true, telegramLinks: { select: { chatId: true }, take: 1 } } } },
  })
  if (!proposed || !request) return null
  const chatId = request.requester.telegramChatId ?? request.requester.telegramLinks[0]?.chatId
  if (!chatId) throw new Error('DAY_PROPOSAL_CLIENT_CHAT_MISSING')

  const payload = { requestId, scheduledAt: proposed.toISOString() }
  await prisma.event.upsert({
    where: { id: proposalId(requestId) },
    create: {
      id: proposalId(requestId), userId: request.requesterUserId, type: 'ZOOM_DAY_PROPOSAL',
      source: 'zoom.commerce', state: 'PENDING', payload,
    },
    update: { state: 'PENDING', payload },
  })
  const delivered = await sendUserTelegramMessage(String(chatId), [
    bold('Коуч пропонує інший день'),
    `${formatProposalDay(request.scheduledAt)} у коуча вихідний. Час лишається твій, змінюється тільки день:`,
    blockquote(`${formatProposalDay(proposed)}\n${formatProposalTime(proposed)}`),
    'Твоє питання збережено.',
  ].join('\n\n'), {
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [
      [{ text: 'ПІДХОДИТЬ', callback_data: `${DAY_PROPOSAL_ACCEPT_PREFIX}${requestId}` }],
      [{ text: 'ЗМІНИТИ ДЕНЬ АБО ЧАС', web_app: { url: buildZoomCalendarUrl({
        zoomRole: 'user', date: dateKey, scheduledAt: proposed.toISOString(), changeRequestId: requestId,
      }) } }],
    ] },
  })
  if (!delivered) throw new Error('DAY_PROPOSAL_DELIVERY_REJECTED')
  return proposed
}

/** Moves the request to the offered day. Repeating it after success changes nothing. */
async function moveToProposedDay(requestId: string, userId: string): Promise<{ expertId: string } | null> {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "ZoomCommerceRequest" WHERE id = ${requestId} FOR UPDATE`
    const [request, proposal] = await Promise.all([
      tx.zoomCommerceRequest.findUnique({ where: { id: requestId } }),
      tx.event.findUnique({ where: { id: proposalId(requestId) } }),
    ])
    const scheduledAt = new Date((proposal?.payload as { scheduledAt?: string } | undefined)?.scheduledAt ?? '')
    if (!request || request.requesterUserId !== userId || Number.isNaN(scheduledAt.getTime())) return null
    if (proposal?.state === 'ACCEPTED') {
      return ['REQUESTED', 'APPROVED_PENDING_PAYMENT'].includes(request.status) ? { expertId: request.expertId } : null
    }
    if (request.status !== 'REQUESTED' || scheduledAt <= new Date()) return null

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`zoom-calendar:INDIVIDUAL:${request.expertId}:${scheduledAt.toISOString().slice(0, 10)}`}))`
    const { candidate } = await getIndividualAvailabilityForScheduledAt({
      expertId: request.expertId, scheduledAt, db: tx, excludeCommerceRequestId: request.id,
    })
    if (!candidate.available) return null

    if (request.zoomSessionId) {
      await tx.zoomSession.update({ where: { id: request.zoomSessionId }, data: { scheduledAt } })
    }
    await tx.zoomCommerceRequest.update({ where: { id: requestId }, data: { scheduledAt } })
    await tx.event.update({ where: { id: proposalId(requestId) }, data: { state: 'ACCEPTED' } })
    return { expertId: request.expertId }
  })
}

/** The client's "it suits me". The coach offered this day, so no second confirmation is needed. */
export async function handleDayProposalCallback(ctx: Context, userId: string | null): Promise<boolean> {
  const action = ctx.callbackQuery && 'data' in ctx.callbackQuery ? ctx.callbackQuery.data : ''
  if (!action.startsWith(DAY_PROPOSAL_ACCEPT_PREFIX)) return false
  const requestId = action.slice(DAY_PROPOSAL_ACCEPT_PREFIX.length)

  const moved = userId ? await moveToProposedDay(requestId, userId) : null
  if (!moved || !userId) {
    await ctx.answerCbQuery('Цей час уже недоступний. Обери інший у календарі.', { show_alert: true })
    return true
  }
  await ctx.answerCbQuery('Чудово, готую оплату')
  const approval = await approveRequest(requestId, moved.expertId)
  if (approval.request.zoomSessionId && approval.checkoutUrl) {
    const { notifyAssignedPrivateSession } = await import('../private/zoom.private-booking.service.js')
    await notifyAssignedPrivateSession({
      commerceRequestId: requestId, sessionId: approval.request.zoomSessionId, userId,
      checkoutUrl: approval.checkoutUrl, origin: 'user_approved',
    })
  }
  await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => undefined)
  return true
}
