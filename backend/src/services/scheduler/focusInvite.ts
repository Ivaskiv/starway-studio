import { AB_TEST_RESULTS, type AbTestResultKey } from '@/products/ab-system/content/abTest.results.js'
import { AB_TEST_OPEN_FOCUS_BUTTON_TEXT, AB_TEST_SHOW_INSIDE_CTA_TEXT } from '@/products/ab-system/content/abTest.shared.js'
import { FOCUS_INVITE } from '@/products/ab-system/content/focusInvite.content.js'

import { prisma } from '../../db/client.js'
import { resolveGreetingName } from '../../lib/telegram/messageFormatter.js'
import { hasActiveFocusSubscription } from '../../modules/subscriptions/payments/focus-access.js'
import { GROUP_PRACTICE_WHERE } from '../../modules/zoom/shared/zoom.session-selection.js'
import type { DeliveryMessage } from '../notifications/delivery/types.js'
import { notificationService } from '../notifications/NotificationService.js'
import { buildTelegramCard } from '../notifications/NotificationService.telegram.js'

const DAY_MS = 86_400_000
/** The last of the five follow-ups goes out on day 7; a quiet week after it. */
const STARTS_AFTER_DAYS = 14
const STOPS_AFTER_DAYS = 90
/** The win-back messages own the first two weeks after a subscription ends. */
const WINBACK_DAYS = 15
const KYIV = 'Europe/Kyiv'

export function toResultKey(value: string | null | undefined): AbTestResultKey | null {
  const key = value?.trim().toLowerCase() ?? ''
  return key in AB_TEST_RESULTS ? key as AbTestResultKey : null
}

export function buildFocusInvite(input: { firstName: string | null; resultKey: AbTestResultKey; practiceAt: Date }): DeliveryMessage {
  const date = input.practiceAt.toLocaleDateString('uk-UA', { timeZone: KYIV, weekday: 'long', day: 'numeric', month: 'long' })
  const time = input.practiceAt.toLocaleTimeString('uk-UA', { timeZone: KYIV, hour: '2-digit', minute: '2-digit' })
  const name = resolveGreetingName(input.firstName)
  const when = FOCUS_INVITE.when(date, time)
  const intro = [
    name ? `${name}, ${when}` : `${when.charAt(0).toUpperCase()}${when.slice(1)}`,
    '',
    FOCUS_INVITE.result(AB_TEST_RESULTS[input.resultKey].title),
    FOCUS_INVITE.point,
  ].join('\n')
  return {
    title: FOCUS_INVITE.title,
    body: intro,
    telegramHtml: buildTelegramCard({ title: FOCUS_INVITE.title, intro }),
    ctaActions: [
      { text: AB_TEST_SHOW_INSIDE_CTA_TEXT, url: `show_inside_${input.resultKey.toUpperCase()}`, mode: 'callback' },
      { text: AB_TEST_OPEN_FOCUS_BUTTON_TEXT, url: 'open_focus_payment', mode: 'callback' },
    ],
  }
}

export async function findNextPractice(now: Date): Promise<Date | null> {
  const session = await prisma.zoomSession.findFirst({
    where: { scheduledAt: { gt: now, lt: new Date(now.getTime() + 8 * DAY_MS) }, status: 'SCHEDULED', ...GROUP_PRACTICE_WHERE },
    orderBy: { scheduledAt: 'asc' },
    select: { scheduledAt: true },
  })
  return session?.scheduledAt ?? null
}

/** No real practice ahead means no message: the invitation always names a real date. */
export async function focusInviteCron(options: { now?: Date; approved?: boolean } = {}): Promise<number> {
  if (!(options.approved ?? FOCUS_INVITE.approvedByCoach)) return 0
  const now = options.now ?? new Date()
  const practiceAt = await findNextPractice(now)
  if (!practiceAt) return 0
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS)

  const users = await prisma.user.findMany({
    where: {
      deletedAt: null,
      role: 'USER',
      telegramEnabled: true,
      testResultType: { not: null },
      testCompletedAt: { gte: daysAgo(STOPS_AFTER_DAYS), lte: daysAgo(STARTS_AFTER_DAYS) },
      notificationPreference: { telegramEnabled: true, aiRemindersEnabled: true },
      productSubscriptions: { none: {
        status: { in: ['active', 'paid', 'trial', 'expired'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: daysAgo(WINBACK_DAYS) } }],
      } },
    },
    select: { id: true, firstName: true, testResultType: true },
  })

  let sent = 0
  for (const user of users) {
    const resultKey = toResultKey(user.testResultType)
    if (!resultKey) continue
    try {
      if (await hasActiveFocusSubscription(user.id)) continue
      const message = buildFocusInvite({ firstName: user.firstName, resultKey, practiceAt })
      if (await notificationService.sendFocusInvite(user.id, message, practiceAt)) sent += 1
    } catch (error) {
      console.warn('[scheduler] focus invitation was not sent', {
        userId: user.id, reason: error instanceof Error ? error.name : 'unknown_error',
      })
    }
  }
  return sent
}
