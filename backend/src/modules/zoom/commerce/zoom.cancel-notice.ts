import { prisma } from '../../../db/client.js'
import { coachBot, sendDedupedTelegramMessage, sendUserTelegramMessage } from '../../../lib/telegram.js'
import { blockquote, bold, escapeTelegramHtml } from '../../../lib/telegram/html.js'
import { resolveCoachChatId } from '../shared/zoom.coach-recipient.js'
import { KYIV_TIME_ZONE } from '../shared/zoom.time.utils.js'
import { buildZoomCalendarUrl } from '../urls.js'

const formatWhen = (value: Date) => value.toLocaleString('uk-UA', {
  timeZone: KYIV_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
})

/** Tells the coach once that the client cancelled. A failed message never undoes the cancellation. */
export async function notifyCoachRequestCancelled(requestId: string): Promise<void> {
  try {
    const request = await prisma.zoomCommerceRequest.findUnique({
      where: { id: requestId },
      include: { requester: { select: { firstName: true, lastName: true } } },
    })
    if (request?.kind !== 'INDIVIDUAL' || request.status !== 'CANCELLED') return

    const noticeId = `zoom-cancel-notice:${requestId}`
    if (await prisma.event.findUnique({ where: { id: noticeId }, select: { id: true } })) return
    const chatId = await resolveCoachChatId(request.expertId)
    if (!chatId) return
    await prisma.event.create({ data: {
      id: noticeId, userId: request.requesterUserId, type: 'ZOOM_CANCEL_NOTICE', source: 'zoom.commerce', payload: { requestId },
    } })

    const name = [request.requester.firstName, request.requester.lastName].filter(Boolean).join(' ').trim() || 'Клієнт'
    await sendDedupedTelegramMessage(chatId, [
      bold('Клієнт скасував запит'),
      blockquote(`${name}\n${formatWhen(request.scheduledAt)} за Києвом`),
      escapeTelegramHtml('Цей час знову вільний для запису.'),
    ].join('\n\n'), { parse_mode: 'HTML' }, coachBot)
  } catch (error) {
    console.error('[zoom/commerce cancel] coach notice failed', {
      requestId, error: error instanceof Error ? error.message : String(error),
    })
  }
}

/** Tells the client once that the coach declined, and leads to another time with the question kept. */
export async function notifyClientRequestRejected(requestId: string): Promise<void> {
  try {
    const request = await prisma.zoomCommerceRequest.findUnique({
      where: { id: requestId },
      include: { requester: { select: { telegramChatId: true, telegramLinks: { select: { chatId: true }, take: 1 } } } },
    })
    if (request?.kind !== 'INDIVIDUAL' || request.status !== 'REJECTED') return

    const noticeId = `zoom-reject-notice:${requestId}`
    if (await prisma.event.findUnique({ where: { id: noticeId }, select: { id: true } })) return
    const chatId = request.requester.telegramChatId ?? request.requester.telegramLinks[0]?.chatId
    if (!chatId) return

    const context = await prisma.event.findUnique({ where: { id: `zoom-context:${requestId}` }, select: { payload: true } })
    const question = (context?.payload as { questionText?: string } | undefined)?.questionText?.trim()
    // The person's own request comes first: an answer without the question is unclear.
    const delivered = await sendUserTelegramMessage(String(chatId), [
      bold('Відповідь на твій запит'),
      blockquote([
        'Індивідуальна сесія',
        `${formatWhen(request.scheduledAt)} за Києвом`,
        ...(question ? [`Питання: ${question}`] : []),
      ].join('\n')),
      'Коуч не зможе провести сесію в цей час. Обери інший, який тобі підходить. Питання вже збережено.',
    ].join('\n\n'), {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{
        text: 'ОБРАТИ ІНШИЙ ЧАС',
        web_app: { url: buildZoomCalendarUrl({ zoomRole: 'user', changeRequestId: requestId }) },
      }]] },
    })
    if (!delivered) throw new Error('client_notice_not_delivered')
    await prisma.event.create({ data: {
      id: noticeId, userId: request.requesterUserId, type: 'ZOOM_REJECT_NOTICE', source: 'zoom.commerce', payload: { requestId },
    } })
  } catch (error) {
    console.error('[zoom/commerce reject] client notice failed', {
      requestId, error: error instanceof Error ? error.message : String(error),
    })
  }
}
