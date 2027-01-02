import type { Context } from 'telegraf'

import { resolveAbTestFollowupCopy } from '@/products/ab-system/content/abTest.followups.js'

import { prisma } from '../../db/client.js'
import { bold, escapeTelegramHtml, replyWithTelegramMessage } from '../../lib/telegram/messageFormatter.js'
import { getAccessControlState } from '../../modules/access/control.service.js'
import { getJournalDayAnchor, getSessionMeta } from '../../modules/daily-cycle/helpers.js'
import { hasActiveFocusSubscription } from '../../modules/subscriptions/payments/focus-access.js'
import { FOCUS_DOJIM_TIMER_IDS } from '../../modules/subscriptions/payments/business/types.js'
import { buildFocusInvite, findNextPractice, toResultKey } from '../scheduler/focusInvite.js'
import { NotificationEvent } from './NotificationEvent.js'
import { buildNotificationMessage } from './NotificationService.message.js'
import { buildTelegramReplyMarkup, compactFocusDojimBlocks, sendFocusDojimBlockMessage } from './NotificationService.telegram.js'

export const TEST_OFFERS_COMMAND = 'test_offers'

const KYIV = 'Europe/Kyiv'
const DAY_MS = 86_400_000
const clock = (date: Date) => date.toLocaleTimeString('uk-UA', { timeZone: KYIV, hour: '2-digit', minute: '2-digit' })
const dayAndClock = (date: Date) => `${date.toLocaleDateString('uk-UA', { timeZone: KYIV, day: '2-digit', month: '2-digit' })} ${clock(date)}`
const FOLLOWUP_LABELS = ['день 1', 'день 2', 'день 3', 'день 5', 'день 7'] as const

/** Says in plain words what this very account gets and why, so silence is never a guess. */
export async function buildAccountStatus(telegramId: string, now = new Date()): Promise<{ html: string; firstName: string | null; resultType: string | null }> {
  const user = await prisma.user.findFirst({
    where: { deletedAt: null, OR: [{ telegramUserId: telegramId }, { telegramChatId: telegramId }] },
    select: { id: true, role: true, firstName: true, testResultType: true, testCompletedAt: true },
  })
  if (!user) return { html: 'Цього акаунта ще немає в базі.', firstName: null, resultType: null }

  const today = getJournalDayAnchor(now)
  const [hasFocus, access, entry, sent, planned] = await Promise.all([
    hasActiveFocusSubscription(user.id),
    getAccessControlState(user.id),
    prisma.dailyEntry.findUnique({ where: { userId_date: { userId: user.id, date: today } }, select: { content: true } }),
    prisma.notification.findMany({
      where: { userId: user.id, channel: 'TELEGRAM', status: 'SENT', createdAt: { gte: new Date(today.getTime() - DAY_MS / 2) } },
      orderBy: { createdAt: 'asc' }, select: { title: true, createdAt: true },
    }),
    prisma.notificationJob.findMany({
      where: { status: 'PENDING', payload: { path: ['userId'], equals: user.id } },
      orderBy: { runAt: 'asc' }, take: 10, select: { runAt: true, payload: true },
    }),
  ])
  const session = (name: 'morning' | 'evening') => {
    const completedAt = getSessionMeta(entry?.content, name).completedAt
    return typeof completedAt === 'string' ? `пройдено о ${clock(new Date(completedAt))}` : 'не пройдено'
  }
  const timerOf = (payload: unknown) => {
    const inner = (payload as { payload?: { flow_timer_id?: unknown }; event?: unknown } | null)
    return String(inner?.payload?.flow_timer_id ?? inner?.event ?? 'повідомлення')
  }
  const lines = [
    `Роль: ${user.role}`,
    `ФОКУС: ${hasFocus ? 'є' : 'немає'}`,
    `Щоденні питання: ${access.hasSubscription ? 'відкриті' : 'закриті'}`,
    `Тест: ${user.testCompletedAt ? `${user.testResultType ?? 'без результату'}, ${dayAndClock(user.testCompletedAt)}` : 'не пройдено'}`,
    `Ранок сьогодні: ${session('morning')}`,
    `Вечір сьогодні: ${session('evening')}`,
    '',
    `Надіслано сьогодні: ${sent.length ? '' : 'нічого'}`,
    ...sent.map(item => `• ${clock(item.createdAt)} ${item.title ?? ''}`),
    `У черзі: ${planned.length ? '' : 'порожньо'}`,
    ...planned.map(item => `• ${dayAndClock(item.runAt)} ${timerOf(item.payload)}`),
    '',
    hasFocus
      ? 'Пропозиції купити сюди не приходять: цей акаунт уже має ФОКУС. Нижче те, що отримує людина без нього.'
      : user.testCompletedAt
        ? 'Пропозиції приходять на 1, 2, 3, 5 і 7 день після результату.'
        : 'Пропозиції почнуться після результату тесту.',
  ]
  return { html: `${bold('Стан цього акаунта')}\n\n${escapeTelegramHtml(lines.join('\n'))}`, firstName: user.firstName, resultType: user.testResultType }
}

/** Shows the real texts in the same chat. Nothing is queued or recorded. */
export async function replyWithOffers(ctx: Context, now = new Date()): Promise<void> {
  const chatId = ctx.chat?.id
  const telegramId = String(ctx.from?.id ?? '')
  if (!chatId || !telegramId) return
  const status = await buildAccountStatus(telegramId, now)
  await replyWithTelegramMessage(ctx, status.html, { parse_mode: 'HTML' })

  const resultKey = toResultKey(status.resultType) ?? 'goal'
  const total = FOCUS_DOJIM_TIMER_IDS.length + 1
  for (const [index, timerId] of FOCUS_DOJIM_TIMER_IDS.entries()) {
    await replyWithTelegramMessage(ctx, `🧪 ${index + 1}/${total}: ${FOLLOWUP_LABELS[index]} після результату`)
    const message = await buildNotificationMessage(NotificationEvent.AB_TEST_FOLLOWUP, {
      id: 'test', firstName: status.firstName, email: null, telegramChatId: null, telegramUserId: null, telegramLinks: [],
    }, { flow_timer_id: timerId, result_key: resultKey })
    const copy = resolveAbTestFollowupCopy(timerId, resultKey, 'legacy', { firstName: status.firstName })
    const blocks = compactFocusDojimBlocks(copy.blocks?.filter(block => block.type !== 'cta') ?? [])
    for (const [position, block] of blocks.entries()) {
      await sendFocusDojimBlockMessage({
        chatId, block, replyMarkup: position === blocks.length - 1 ? buildTelegramReplyMarkup(message) : undefined,
      })
    }
  }

  const practiceAt = await findNextPractice(now)
  await replyWithTelegramMessage(ctx, practiceAt
    ? `🧪 ${total}/${total}: далі щосуботи перед практикою (чернетка, людям ще не надсилається)`
    : `🧪 ${total}/${total}: щотижневого запрошення немає, бо найближчої практики немає в календарі`)
  if (!practiceAt) return
  const invite = buildFocusInvite({ firstName: status.firstName, resultKey, practiceAt })
  await replyWithTelegramMessage(ctx, invite.telegramHtml ?? invite.body, { parse_mode: 'HTML', reply_markup: buildTelegramReplyMarkup(invite) })
}
