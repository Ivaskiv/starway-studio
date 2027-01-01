import { prisma } from '../../../db/client.js'
import { coachBot, sendDedupedTelegramMessage } from '../../../lib/telegram.js'
import { blockquote, bold, escapeTelegramHtml } from '../../../lib/telegram/html.js'
import { resolveCoachChatId } from '../shared/zoom.coach-recipient.js'
import { KYIV_TIME_ZONE } from '../shared/zoom.time.utils.js'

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
    const when = request.scheduledAt.toLocaleString('uk-UA', {
      timeZone: KYIV_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
    })
    await sendDedupedTelegramMessage(chatId, [
      bold('Клієнт скасував запит'),
      blockquote(`${name}\n${when} за Києвом`),
      escapeTelegramHtml('Цей час знову вільний для запису.'),
    ].join('\n\n'), { parse_mode: 'HTML' }, coachBot)
  } catch (error) {
    console.error('[zoom/commerce cancel] coach notice failed', {
      requestId, error: error instanceof Error ? error.message : String(error),
    })
  }
}
