import { prisma } from '../../../../db/client.js'
import { bot } from '../../../../lib/telegram.js'
import { sendTelegramMessage } from '../../../../lib/telegram/messageFormatter.js'
import { NotificationType } from '@starway/db/prisma-client'
import { notificationJobService } from '../../../../services/notifications/services/NotificationJobService.js'

export const FOCUS_PAYMENT_ONBOARDING_EVENT = 'FOCUS_PAYMENT_ONBOARDING'
export const FOCUS_PAYMENT_ONBOARDING_JOB_KIND = 'FOCUS_PAYMENT_ONBOARDING'

/** Return the first-lead instant using local Kyiv calendar days, including DST. */
export function resolveFocusFirstLeadAt(activation: Date): Date {
  if (!Number.isFinite(activation.getTime())) throw new Error('invalid_focus_activation')
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(activation)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const weekdays: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
  const weekday = weekdays[values.weekday]
  if (weekday === undefined) throw new Error('invalid_kyiv_weekday')
  const localTarget = new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day) + ((7 - weekday) % 7) + 8, 10))
  const offsetParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Kyiv', timeZoneName: 'shortOffset',
  }).formatToParts(localTarget)
  const offset = offsetParts.find((part) => part.type === 'timeZoneName')?.value
  const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offset ?? '')
  if (!match) throw new Error('invalid_kyiv_offset')
  const minutes = (Number(match[2]) * 60 + Number(match[3] ?? 0)) * (match[1] === '+' ? 1 : -1)
  return new Date(localTarget.getTime() - minutes * 60_000)
}

export async function resolveFirstConfirmedFocusPayment(userId: string) {
  return prisma.paymentLog.findFirst({
    where: {
      userId, status: 'SUCCESS', processedAt: { not: null },
      OR: [
        { orderReference: { startsWith: 'focus_' } },
        { metadata: { path: ['productId'], equals: 'focus' } },
      ],
    },
    select: { id: true, processedAt: true },
    orderBy: [{ processedAt: 'asc' }, { id: 'asc' }],
  })
}

/** Recovered on both an initial confirmed callback and an authenticated replay. */
export async function enqueueFocusFirstLeadForPayment(orderReference: string): Promise<void> {
  const payment = await prisma.paymentLog.findUnique({
    where: { orderReference },
    select: { userId: true, status: true, processedAt: true, metadata: true },
  })
  const metadata = payment?.metadata
  const productId = metadata && typeof metadata === 'object' && !Array.isArray(metadata)
    ? metadata.productId : undefined
  if (!payment || payment.status !== 'SUCCESS' || !payment.processedAt ||
      (productId !== 'focus' && !(productId == null && orderReference.startsWith('focus_')))) return

  const first = await resolveFirstConfirmedFocusPayment(payment.userId)
  if (!first?.processedAt || !Number.isFinite(first.processedAt.getTime())) throw new Error('focus_first_lead_activation_missing')
  const subscription = await prisma.productSubscription.findFirst({
    where: { userId: payment.userId, product: { code: { equals: 'focus', mode: 'insensitive' } } },
    select: { id: true },
  })
  if (!subscription) throw new Error('focus_first_lead_subscription_missing')
  if (!await notificationJobService.isQueueAvailable()) throw new Error('focus_first_lead_queue_unavailable')
  const idempotencyKey = `focus-to-ai-first-lead:${first.id}`
  await notificationJobService.enqueueOnce(NotificationType.AI_REMINDER, {
    event: 'FOCUS_TO_AI_FIRST_LEAD', userId: payment.userId,
    payload: {
      acquisition_context: 'focus_weekly_lifecycle',
      first_focus_payment_id: first.id,
      first_focus_activation_at: first.processedAt.toISOString(),
      focus_subscription_id: subscription.id,
      idempotencyKey,
    },
  }, resolveFocusFirstLeadAt(first.processedAt), idempotencyKey)
}

/**
 * PaymentLog is append-only per WayForPay order reference. Unlike
 * ProductSubscription.paidAt, its first successful `processedAt` survives
 * FOCUS renewals and is therefore the only existing activation timestamp
 * suitable for a lifecycle calculation.
 */
export async function resolveFirstConfirmedFocusActivation(userId: string): Promise<Date | null> {
  const payment = await resolveFirstConfirmedFocusPayment(userId)
  return payment?.processedAt ?? null
}

type FocusPaymentOnboardingJobPayload = {
  kind: typeof FOCUS_PAYMENT_ONBOARDING_JOB_KIND
  subscriptionId: string
  chatId: string
  firstName: string | null
  planLabel: string
  accessUntil: string | null
  upcomingLines: string
  idempotencyKey: string
}

export function getSafeName(firstName?: string | null): string {
  if (!firstName) return ''
  return firstName
    .replace(/[<>{}\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
}

function resolveZoomCalendarUrl(): string | null {
  const candidates = [
    process.env.TELEGRAM_WEBAPP_BASE_URL?.trim() ?? '',
    process.env.TELEGRAM_PUBLIC_FRONTEND_URL?.trim() ?? '',
    process.env.PUBLIC_FRONTEND_URL?.trim() ?? '',
    process.env.FRONTEND_URL?.trim() ?? '',
  ].filter(Boolean)

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate)
      if (!parsed.host) continue
      return `${candidate.replace(/\/$/, '')}/miniapp/zoom-calendar`
    } catch {
      continue
    }
  }

  return null
}

async function sendTelegramMessageWithFallback(
  chatId: string,
  text: string,
  options?: Parameters<typeof bot.telegram.sendMessage>[2],
): Promise<boolean> {
  try {
    await sendTelegramMessage(bot, chatId, text, {
      replyMarkup: options?.reply_markup,
      disableWebPagePreview:
        typeof options?.link_preview_options === 'object'
        && options?.link_preview_options !== null
        && 'is_disabled' in options.link_preview_options
        ? Boolean((options.link_preview_options as { is_disabled?: unknown }).is_disabled)
        : false,
    })
    return true
  } catch (error) {
    console.error('[payment] rich telegram send failed, retrying plain text', {
      chatId,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await sendTelegramMessage(bot, chatId, text)
    return true
  } catch (error) {
    console.error('[payment] plain telegram send failed', {
      chatId,
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

async function sendUpcomingScheduleSummary(input: {
  chatId: string
  lines: string
  zoomUrl: string | null
}) {
  const text =
    `Календар Zoom-практик:\n\n${input.lines}\n\n` +
    'Посилання на підключення надходить автоматично за 2 години до початку кожної сесії.'

  if (!input.zoomUrl) {
    return sendTelegramMessageWithFallback(input.chatId, text)
  }

  return sendTelegramMessageWithFallback(input.chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [
          process.env.TELEGRAM_WEBAPP_BASE_URL?.trim()
            ? {
                text: 'ПЕРЕГЛЯНУТИ КАЛЕНДАР',
                web_app: { url: input.zoomUrl },
              }
            : { text: 'ПЕРЕГЛЯНУТИ КАЛЕНДАР', url: input.zoomUrl },
        ],
      ],
    },
  })
}

async function sendFocusAccessConfirmation(input: {
  chatId: string
  firstName: string | null
  planLabel: string
  accessUntilLine: string
  zoomUrl: string | null
}) {
  const name = getSafeName(input.firstName)
  const greeting = name ? `${name}, ` : ''
  const baseText =
    `${greeting}Доступ до ФОКУС активовано ✅\n\n` +
    `Тариф: ${input.planLabel}\n` +
    `${input.accessUntilLine}\n\n` +
    'Що тобі вже доступно:\n' +
    '• календар Zoom-практик\n' +
    '• запис на найближчий Zoom\n' +
    '• канал ФОКУС\n' +
    '• /start відкриває твій екран ФОКУС'

  if (!input.zoomUrl) {
    return sendTelegramMessageWithFallback(
      input.chatId,
      `${baseText}\n\nКалендар тимчасово без кнопки. Напиши /start, щоб продовжити.`,
    )
  }

  return sendTelegramMessageWithFallback(
    input.chatId,
    `${baseText}\n\nПочни з календаря практик нижче.`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            process.env.TELEGRAM_WEBAPP_BASE_URL?.trim()
              ? {
                  text: 'ВІДКРИТИ КАЛЕНДАР ZOOM',
                  web_app: { url: input.zoomUrl },
                }
              : { text: 'ВІДКРИТИ КАЛЕНДАР ZOOM', url: input.zoomUrl },
          ],
        ],
      },
    },
  )
}

type FocusPaymentOnboardingInput = {
  userId: string
  orderReference: string
  paidUser: {
    id: string
    firstName: string | null
    telegramChatId: string | null
    telegramLinks: Array<{ chatId: string | null }>
  } | null
  focusSubscription: {
    id: string
    focusWelcomedAt: Date | null
    expiresAt: Date | null
  } | null
  canonicalSubscription: {
    currentPeriodEnd: Date | null
  } | null
  planLabel: string
  upcomingLines: string
}

export function isFocusPaymentOnboardingJobPayload(
  payload: Record<string, unknown>,
): payload is FocusPaymentOnboardingJobPayload {
  return payload.kind === FOCUS_PAYMENT_ONBOARDING_JOB_KIND
    && typeof payload.subscriptionId === 'string'
    && typeof payload.chatId === 'string'
    && (typeof payload.firstName === 'string' || payload.firstName === null)
    && typeof payload.planLabel === 'string'
    && (typeof payload.accessUntil === 'string' || payload.accessUntil === null)
    && typeof payload.upcomingLines === 'string'
    && typeof payload.idempotencyKey === 'string'
}

/**
 * Runs only from NotificationJob after its durable lease has been claimed.
 * focusWelcomedAt is the application acknowledgment: a reclaimed job after
 * that update exits without another application-side Telegram dispatch.
 */
export async function deliverFocusPaymentOnboardingJob(
  payload: FocusPaymentOnboardingJobPayload,
): Promise<void> {
  const subscription = await prisma.productSubscription.findUnique({
    where: { id: payload.subscriptionId },
    select: { focusWelcomedAt: true },
  })
  if (!subscription || subscription.focusWelcomedAt) {
    return
  }

  const zoomUrl = resolveZoomCalendarUrl()
  const accessUntilDate = payload.accessUntil ? new Date(payload.accessUntil) : null
  const accessUntilLine = accessUntilDate && !Number.isNaN(accessUntilDate.getTime())
    ? `Доступ активний до ${accessUntilDate.toLocaleDateString('uk-UA')}`
    : 'Доступ уже активний'
  const confirmationSent = await sendFocusAccessConfirmation({
    chatId: payload.chatId,
    firstName: payload.firstName,
    planLabel: payload.planLabel,
    accessUntilLine,
    zoomUrl,
  })
  if (!confirmationSent) {
    throw new Error('focus_payment_onboarding_delivery_failed')
  }

  if (payload.upcomingLines.trim()) {
    await sendUpcomingScheduleSummary({
      chatId: payload.chatId,
      lines: payload.upcomingLines,
      zoomUrl,
    })
  }

  await prisma.productSubscription.updateMany({
    where: { id: payload.subscriptionId, focusWelcomedAt: null },
    data: { focusWelcomedAt: new Date() },
  })
}

export function resolvePaidTelegramChatId(input: {
  userId: string
  paidUser: FocusPaymentOnboardingInput['paidUser']
  operation: string
}): string | null {
  const paidChatId =
    input.paidUser?.telegramChatId ??
    input.paidUser?.telegramLinks[0]?.chatId ??
    null

  if (!paidChatId) {
    console.warn('[PAYMENT_LIFECYCLE] telegram_notification_skipped', {
      userId: input.userId,
      operation: input.operation,
      reason: 'missing_chat_id',
      hasPaidUser: Boolean(input.paidUser),
      telegramChatId: input.paidUser?.telegramChatId ?? null,
      telegramLinksCount: input.paidUser?.telegramLinks.length ?? 0,
    })
    return null
  }

  return paidChatId
}

export async function sendFocusPaymentOnboardingIfNeeded(
  input: FocusPaymentOnboardingInput
): Promise<boolean> {
  const paidChatId = resolvePaidTelegramChatId({
    userId: input.userId,
    paidUser: input.paidUser,
    operation: 'focus_payment_onboarding',
  })
  if (!paidChatId || !input.paidUser) {
    return false
  }

  if (input.focusSubscription?.focusWelcomedAt) {
    console.info('[PAYMENT_LIFECYCLE] focus onboarding skipped', {
      userId: input.userId,
      reason: 'already_sent',
      sentAt: input.focusSubscription.focusWelcomedAt.toISOString(),
    })
    return true
  }

  if (!input.focusSubscription?.id) {
    console.warn('[PAYMENT_LIFECYCLE] focus onboarding skipped', {
      userId: input.userId,
      reason: 'missing_focus_subscription',
    })
    return false
  }

  const accessUntilDate =
    input.canonicalSubscription?.currentPeriodEnd ??
    input.focusSubscription?.expiresAt ??
    null
  const idempotencyKey = `focus-payment-onboarding:${input.focusSubscription.id}`
  await notificationJobService.enqueueOnce(
    NotificationType.SUBSCRIPTION,
    {
      event: FOCUS_PAYMENT_ONBOARDING_EVENT,
      userId: input.userId,
      payload: {
        kind: FOCUS_PAYMENT_ONBOARDING_JOB_KIND,
        subscriptionId: input.focusSubscription.id,
        chatId: paidChatId,
        firstName: input.paidUser.firstName,
        planLabel: input.planLabel,
        accessUntil: accessUntilDate?.toISOString() ?? null,
        upcomingLines: input.upcomingLines,
        idempotencyKey,
      },
    },
    new Date(),
    idempotencyKey,
  )

  return true
}

export function extractUserIdFromOrderRef(orderReference: string): string | null {
  const normalized = String(orderReference ?? '').trim()
  if (!normalized) return null
  const uuidMatch = normalized.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i
  )
  return uuidMatch?.[0] ?? null
}
