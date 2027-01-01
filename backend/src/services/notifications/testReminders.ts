import type { Context } from 'telegraf'
import { prisma } from '../../db/client.js'
import {
  buildMorningMessage,
  buildMorningRecord,
  MORNING_RHYTHM_CALLBACK_PREFIX,
  MORNING_RHYTHM_OPTIONS,
  MORNING_RHYTHM_TEST_PREFIX,
  type MorningFacts,
} from '../../lib/notifications/morningMessage.content.js'
import { isTestAccount } from '../../modules/subscriptions/payments/test-payer.js'
import { replyWithTelegramMessage } from '../../lib/telegram/messageFormatter.js'
import { buildMicroTaskReminder } from './microTaskReminder.js'
import { NotificationEvent } from './NotificationEvent.js'
import { buildMiniAppStartUrl } from './NotificationService.foundation.js'
import { buildNotificationMessage } from './NotificationService.message.js'
import { buildTelegramReplyMarkup } from './NotificationService.telegram.js'

export const TEST_REMINDERS_COMMAND = 'test_reminders'

type Sample = { label: string; html: string; replyMarkup?: ReturnType<typeof buildTelegramReplyMarkup> }

const EMPTY: MorningFacts = {
  name: 'Ірина', day: '2027-01-04', isFirst: false, askRhythm: false, practice: null,
  yesterday: null, nextStep: null, point: { key: 'goal', title: 'ЦІЛЬ' }, goal: null,
}

/** Invented people and answers only: a sample never shows anyone's real diary. */
const MORNING_SAMPLES: ReadonlyArray<{ label: string; facts: Partial<MorningFacts> }> = [
  { label: 'вчора все закрито', facts: { yesterday: { win: 'Сказала «ні» без пояснень', tasksDone: 2, tasksTotal: 3 }, nextStep: 'Дзвінок бухгалтеру' } },
  { label: 'вечір не закрито', facts: { day: '2027-01-05', yesterday: { win: null, tasksDone: 0, tasksTotal: 3 }, nextStep: 'Дзвінок бухгалтеру' } },
  { label: 'вчора була тиша', facts: { day: '2027-01-06', goal: 'Власна студія до осені' } },
  { label: 'день практики', facts: { day: '2027-01-07', practice: { time: '19:00', question: 'Як обрати між двома проєктами?' } } },
  { label: 'перший ранок', facts: { isFirst: true } },
  { label: 'три ранки тиші', facts: { askRhythm: true } },
]

/**
 * Only in the private chat where the command was typed: a super admin and, when `testAccounts` is set, the developer's
 * test accounts. The coach bot must not set it, because its samples hold real numbers.
 */
export async function mayTestReminders(ctx: Context, options: { testAccounts?: boolean } = {}): Promise<boolean> {
  const telegramId = String(ctx.from?.id ?? '').trim()
  if (!telegramId || ctx.chat?.type !== 'private') return false
  if (options.testAccounts && isTestAccount(telegramId)) return true
  const user = await prisma.user.findFirst({
    where: { role: 'SUPERADMIN', deletedAt: null, OR: [{ telegramUserId: telegramId }, { telegramChatId: telegramId }] },
    select: { id: true },
  })
  if (!user) await replyWithTelegramMessage(ctx, 'Ця команда працює лише з акаунта адміністратора.')
  return Boolean(user)
}

export async function buildUserReminderSamples(): Promise<Sample[]> {
  const mornings = MORNING_SAMPLES.map(({ label, facts }): Sample => {
    const message = buildMorningMessage({ ...EMPTY, ...facts })
    return {
      label: `ранок, ${label}`,
      html: message.html,
      replyMarkup: buildTelegramReplyMarkup({
        title: message.title,
        body: message.body,
        ...(message.button
          ? { ctaText: message.button, ctaUrl: buildMiniAppStartUrl('ai_morning'), ctaMode: 'web_app' as const }
          : {
              ctaActions: MORNING_RHYTHM_OPTIONS.map((option, index) => ({
                text: option.label,
                url: `${MORNING_RHYTHM_CALLBACK_PREFIX}${MORNING_RHYTHM_TEST_PREFIX}${option.mode}`,
                mode: 'callback' as const,
                row: index < 2 ? 1 : 2,
              })),
            }),
      }),
    }
  })
  const evening = await buildNotificationMessage(NotificationEvent.DAILY_EVENING_DUE, {
    id: 'test', firstName: 'Ірина', email: null, telegramChatId: null, telegramUserId: null, telegramLinks: [],
  }, { openTask: 'Дзвінок бухгалтеру' })
  const midday = buildMicroTaskReminder('Дзвінок бухгалтеру')
  return [
    ...mornings,
    { label: 'ранок після сесії, рядок щоденника', html: buildMorningRecord('Дзвінок бухгалтеру') },
    { label: 'день, дія ще не почата', html: midday.telegramHtml, replyMarkup: buildTelegramReplyMarkup(midday) },
    { label: 'вечір з незакритою дією', html: evening.telegramHtml ?? evening.body, replyMarkup: buildTelegramReplyMarkup(evening) },
  ]
}

/** Coach side: the daily report with today's real numbers and a request card with invented data. */
export async function replyWithCoachSamples(ctx: Context): Promise<void> {
  // The report takes a while to build, so the card goes first.
  await replyWithSamples(ctx, [await buildTicketSample()], 2)
  await replyWithSamples(ctx, [await buildBriefingSample()], 2, 1)
}

async function buildTicketSample(): Promise<Sample> {
  const { renderIndividualTicket } = await import('../../modules/zoom/commerce/zoom.commerce-telegram.js')
  return {
    label: 'запит на індивідуальну сесію',
    html: renderIndividualTicket({
      name: 'Ірина Тестова', username: 'iryna_test', phone: null, testResult: 'ЦІЛЬ', focus: 'без підписки',
      scheduledAt: new Date('2027-01-08T13:00:00.000Z'), topic: null, price: '60 €',
      question: 'Як обрати між двома проєктами?',
    }, 'requested'),
  }
}

async function buildBriefingSample(): Promise<Sample> {
  const [{ loadDailyCoachBriefingData }, { buildCoachDailyBriefingText }] = await Promise.all([
    import('../scheduler/daily/coach/data.js'),
    import('../scheduler/daily/coach/report.js'),
  ])
  return { label: 'щоденний звіт', html: await buildCoachDailyBriefingText(await loadDailyCoachBriefingData()) }
}

/** Replies in the same chat. Nothing is queued or recorded, so the real schedule is untouched. */
export async function replyWithSamples(
  ctx: Context, samples: Sample[], total = samples.length, offset = 0,
): Promise<void> {
  for (const [index, sample] of samples.entries()) {
    await replyWithTelegramMessage(ctx, `🧪 Тест ${offset + index + 1}/${total}: ${sample.label}\n\n${sample.html}`, {
      parse_mode: 'HTML',
      ...(sample.replyMarkup ? { reply_markup: sample.replyMarkup } : {}),
    })
  }
}
