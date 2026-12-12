import { getIndividualSessionStatusLabel } from '../../zoom/domain/individual-session-lifecycle.js'
import type { StartContext } from './start.shared.js'
import { type StartUserSnapshot, getHoursSince } from './start.js'
import { loadAbTestProgress } from '@/products/ab-system/telegram/progress.js'
import {
  getAbTestResultDefinition,
  interpolateFirstName,
} from '@/products/ab-system/content/abTest.results.js'
import { getUserAccessState } from '../../subscriptions/payments/focus-access.js'
import { prisma } from '../../../db/client.js'
import {
  getCurrentWeekZoomOverview,
  getUpcomingZoomBookingView,
} from '../../zoom/service.js'
import {
  getCommerceCheckoutUrl,
  getUserCalendarRequestsForWindow,
} from '../../zoom/commerce/zoom.commerce-request.service.js'
import { buildZoomCalendarUrl } from '../../zoom/urls.js'
import { getTelegramAppUrl } from '../keyboards.js'
import { resolveTelegramWebappUrl } from '../../../config/webapp.js'
import {
  buildCanonicalResultKeyboard,
  resolveCanonicalResultActionPolicy,
} from '@/products/ab-system/telegram/keyboard-policy.js'
import { bold, escapeTelegramHtml, joinBlocks } from '../../../lib/telegram/messageFormatter.js'
import { telegramContentRegistry } from '../content/contentRegistry.js'
import {
  type StartMessagePayload,
  expiredMessage,
  offerShownMessage,
  postZoom1Message,
  testDoneMessage,
  testInProgressMessage,
  upsellMessage,
  welcomeMessage,
  testNotStartedMessage,
  zoomSection,
  zoomMemberMessage,
} from './abTest.start.js'

const KYIV_TIMEZONE = 'Europe/Kyiv'
const DAY_MS = 24 * 60 * 60 * 1000

type HomeMessagePayload = StartMessagePayload & {
  digestText?: string
}

export type StartEntryMessage = StartMessagePayload & {
  photo: string
}

type CanonicalResultKey = Parameters<typeof buildCanonicalResultKeyboard>[0]['resultKey']

const CANONICAL_RESULT_KEYS: readonly CanonicalResultKey[] = [
  'state',
  'goal',
  'choice',
  'decision',
  'action',
]

function resolveCanonicalResultKey(value: string | null | undefined): CanonicalResultKey | null {
  const normalized = value?.trim().toLowerCase()
  return normalized && CANONICAL_RESULT_KEYS.includes(normalized as CanonicalResultKey)
    ? normalized as CanonicalResultKey
    : null
}

function buildPreviewZoomCalendarButtons(input: {
  resultKey: CanonicalResultKey
  zoomCalendarUrl: string
}): StartMessagePayload['buttons'] {
  const canonicalKeyboard = buildCanonicalResultKeyboard({
    resultKey: input.resultKey,
    hasFocus: false,
    isMyBooking: false,
    zoomCalendarUrl: input.zoomCalendarUrl,
  })
  const [, focusRow, programRow] = canonicalKeyboard.inline_keyboard
  const focusButton = focusRow?.[0]
  const programButton = programRow?.[0]

  if (!focusButton || !programButton) {
    throw new Error('CANONICAL_WORKSPACE_CONTINUATION_BUTTONS_UNAVAILABLE')
  }

  return [
    [focusButton, programButton],
  ] as StartMessagePayload['buttons']
}

function getKyivDateKey(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: KYIV_TIMEZONE,
  }).format(value)
}

function formatWeekRange(from: Date, to: Date): string {
  const month = (value: Date) => new Intl.DateTimeFormat('uk-UA', {
    month: 'long',
    timeZone: KYIV_TIMEZONE,
  }).format(value).replace(/\.$/, '').toLocaleUpperCase('uk-UA')
  const day = (value: Date) => new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    timeZone: KYIV_TIMEZONE,
  }).format(value)

  return month(from) === month(to)
    ? `${day(from)}–${day(to)} ${month(to)}`
    : `${day(from)} ${month(from)} – ${day(to)} ${month(to)}`
}

function formatSessionTime(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: KYIV_TIMEZONE,
  }).format(new Date(value))
}

function formatCommercePaymentLabel(amount: unknown, currency: string): string {
  const value = Number(amount)
  const formattedAmount = new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
  return `${formattedAmount} ${currency === 'UAH' ? 'ГРН' : currency}`
}

function formatAccessDate(value: Date | null): string | null {
  if (!value) return null

  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: KYIV_TIMEZONE,
  }).format(value).replace(/\.$/, '')
}

function formatZoomDateTime(value: Date): string {
  const dateLabel = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    timeZone: KYIV_TIMEZONE,
  }).format(value)

  const timeLabel = new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: KYIV_TIMEZONE,
  }).format(value)

  return `${dateLabel} о ${timeLabel} за Києвом`
}

function resolveAccessStatusText(input: {
  state: Awaited<ReturnType<typeof getUserAccessState>> | null
}): string {
  const expiresAt = formatAccessDate(input.state?.expiresAt ?? null)

  switch (input.state?.state) {
    case 'PREMIUM':
      return expiresAt
        ? `Зараз у тебе активний пробний доступ до Zoom до ${expiresAt}.`
        : 'Зараз у тебе активний пробний доступ до Zoom.'

    case 'FOCUS_ACTIVE':
      return expiresAt
        ? `Зараз у тебе активна підписка ФОКУС до ${expiresAt}.`
        : 'Зараз у тебе активна підписка ФОКУС.'

    case 'FREE_WEEK1':
      return expiresAt
        ? `Зараз у тебе активний безкоштовний доступ до першого тижня ФОКУС до ${expiresAt}.`
        : 'Зараз у тебе активний безкоштовний доступ до першого тижня ФОКУС.'

    case 'NO_ACCESS':
    default:
      return expiresAt
        ? `Зараз активного доступу до Zoom-практик немає. Попередній доступ завершився ${expiresAt}.`
        : 'Зараз активного доступу до Zoom-практик немає.'
  }
}

function resolveZoomStatusText(input: {
  upcomingZoom: Awaited<ReturnType<typeof getUpcomingZoomBookingView>> | null
}): string[] {
  if (!input.upcomingZoom) {
    return ['Найближча групова Zoom-практика ще не запланована.']
  }

  return [
    `Найближча групова Zoom-практика — ${formatZoomDateTime(input.upcomingZoom.scheduledAt)}.`,
    input.upcomingZoom.isMyBooking
      ? 'Ти вже записана на неї.'
      : 'Ти ще не записувалась на неї.',
  ]
}

function formatSessionType(value: string): 'group' | 'individual' | 'battle' | 'intensive' | 'other' {
  switch (value.toLowerCase()) {
    case 'group':
    case 'group_practice':
      return 'group'
    case 'individual':
    case 'private':
      return 'individual'
    case 'battle_review':
      return 'battle'
    case 'intensive':
      return 'intensive'
    default:
      return 'other'
  }
}

function formatSessionStatus(
  value: string,
  commerceStatus?: string,
  isIndividual = false,
): string {
  if (isIndividual) {
    return getIndividualSessionStatusLabel({
      role: 'user',
      sessionStatus: value,
      commerceStatus: commerceStatus as
        | 'REQUESTED'
        | 'APPROVED_PENDING_PAYMENT'
        | 'PAID'
        | 'REJECTED'
        | 'EXPIRED'
        | 'CANCELLED'
        | undefined,
    })
  }

  switch (value.toUpperCase()) {
    case 'SCHEDULED':
      return 'Заплановано'
    case 'ACTIVE':
      return 'Активна'
    case 'COMPLETED':
      return 'Завершено'
    case 'CANCELLED':
      return 'Скасовано'
    default:
      return 'Статус недоступний'
  }
}

function formatWeeklySchedule(
  overview: Awaited<ReturnType<typeof getCurrentWeekZoomOverview>>,
  commerceBySessionId: ReadonlyMap<string, string>,
): { blocks: string[]; total: number } {
  const from = new Date(overview.week.from)
  const to = new Date(from.getTime() + 6 * DAY_MS)
  const sessionsByDay = new Map<string, typeof overview.sessions>()
  const todayKey = getKyivDateKey(new Date())

  for (const session of overview.sessions) {
    const key = getKyivDateKey(new Date(session.scheduledAt))
    sessionsByDay.set(key, [...(sessionsByDay.get(key) ?? []), session])
  }

  const blocks = [bold(formatWeekRange(from, to))]
  let total = 0

  for (let index = 0; index < 7; index += 1) {
    const day = new Date(from.getTime() + index * DAY_MS)
    const key = getKyivDateKey(day)
    const weekday = new Intl.DateTimeFormat('uk-UA', {
      weekday: 'short',
      timeZone: KYIV_TIMEZONE,
    }).format(day).replace(/\.$/, '')
    const [, month, date] = key.split('-')
    const dayLabel = `${weekday.toLocaleUpperCase('uk-UA')} · ${Number(date)}.${month}${key === todayKey ? ' · Сьогодні' : ''}`
    const daySessions = [...(sessionsByDay.get(key) ?? [])].sort(
      (left, right) =>
        new Date(left.scheduledAt).getTime() - new Date(right.scheduledAt).getTime(),
    )

    if (daySessions.length === 0) continue
    const sessionLines: string[] = []

    for (const session of daySessions) {
      const sessionType = formatSessionType(session.type)
      const time = formatSessionTime(session.scheduledAt)
      const topic = session.topic.trim()
      const status = formatSessionStatus(
        session.status,
        commerceBySessionId.get(session.id),
        sessionType === 'individual',
      )
      const escapedTime = escapeTelegramHtml(time)
      const escapedTopic = escapeTelegramHtml(topic)
      const escapedStatus = escapeTelegramHtml(status)

      if (sessionType === 'group') {
        const count = session.attendeesCount > 0 ? `${session.attendeesCount} учасників` : ''
        sessionLines.push([
          `🟢 ${escapedTime}`,
          `Групова практика${topic ? ` «${escapedTopic}»` : ''}`,
          count,
          escapedStatus,
        ].filter(Boolean).join(' · '))
      } else if (sessionType === 'individual') {
        sessionLines.push([
          `🔵 ${escapedTime}`,
          'Індивідуальна',
          escapedTopic,
          escapedStatus,
        ].filter(Boolean).join(' · '))
      } else if (sessionType === 'battle') {
        sessionLines.push([
          `🟣 ${escapedTime}`,
          'Zoom Battle',
          escapedTopic,
          escapedStatus,
        ].filter(Boolean).join(' · '))
      } else {
        sessionLines.push([
          escapedTime,
          sessionType === 'intensive' ? 'Інтенсив' : 'Zoom-сесія',
          escapedTopic,
          escapedStatus,
        ].filter(Boolean).join(' · '))
      }
    }
    total += daySessions.length
    blocks.push([bold(dayLabel), ...sessionLines].join('\n'))
  }

  return { blocks, total }
}

async function loadUserHomeSchedule(userId: string) {
  const overview = await getCurrentWeekZoomOverview({
    userId,
    role: 'user',
  })

  const commerceRequests = await getUserCalendarRequestsForWindow({
    requesterUserId: userId,
    from: new Date(overview.week.from),
    to: new Date(overview.week.to),
    includeInactive: true,
  })

  // Requests are returned newest first. One session gets exactly one
  // effective commerce state in the USER presentation.
  const commerceBySessionId = new Map<string, string>()
  for (const request of commerceRequests) {
    if (request.zoomSessionId && !commerceBySessionId.has(request.zoomSessionId)) {
      commerceBySessionId.set(request.zoomSessionId, request.status)
    }
  }

  // Calendar overview does not necessarily contain REQUESTED/PENDING
  // Individual/Battle sessions because the requester is not an attendee
  // until payment. Merge those USER-owned commerce sessions here.
  const mergedSessions = new Map(
    overview.sessions.map(session => [session.id, session] as const),
  )

  for (const request of commerceRequests) {
    const session = request.zoomSession
    if (!session || mergedSessions.has(session.id)) continue


    mergedSessions.set(session.id, {
      id: session.id,
      scheduledAt: session.scheduledAt.toISOString(),
      topic: session.topic,
      status: session.status,
      type: session.type,
      zoomLink: '',
      attendeesCount: 0,
      questionPreviews: [],
      questionsCount: 0,
      remainingQuestionsCount: 0,
      isMyBooking: request.status === 'PAID',
      audioFileId: null,
      hasAudio: false,
    })
  }

  const mergedOverview = {
    ...overview,
    sessions: [...mergedSessions.values()].sort(
      (left, right) =>
        new Date(left.scheduledAt).getTime()
        - new Date(right.scheduledAt).getTime(),
    ),
  }

  const paymentButtons: StartMessagePayload['buttons'] = []

  for (const request of commerceRequests) {
    if (
      request.status !== 'APPROVED_PENDING_PAYMENT'
      || !request.zoomSessionId
      || commerceBySessionId.get(request.zoomSessionId) !== request.status
    ) {
      continue
    }

    const url = await getCommerceCheckoutUrl(request.id, userId)

    if (url) {
      paymentButtons.push([{
        text: `ОПЛАТИТИ СЕСІЮ — ${formatCommercePaymentLabel(request.amount, request.currency)}`,
        url,
      }])
    }
  }

  const userZoomCalendarUrl = buildZoomCalendarUrl()

  return {
    schedule: formatWeeklySchedule(mergedOverview, commerceBySessionId),
    userZoomCalendarUrl,
    paymentButtons,
  }
}

export async function buildUserSessionsMessage(userId: string): Promise<StartMessagePayload> {
  const { schedule, userZoomCalendarUrl, paymentButtons } = await loadUserHomeSchedule(userId)
  return {
    text: joinBlocks([
      bold('Мої сесії'),
      ...(schedule.total ? schedule.blocks : ['Запланованих сесій поки немає']),
    ]),
    buttons: [...paymentButtons, [{ text: '📅 ВІДКРИТИ МІЙ КАЛЕНДАР ZOOM', web_app: { url: userZoomCalendarUrl } }]],
  }
}

const NAME_PLACEHOLDER = /telegram-guest|\b(?:guest|admin|bot|test|team)\b|команд/i
const NAME_INVALID_CHARS = /[&@#/_\d]|\p{Extended_Pictographic}/u

/** Returns a usable first name or null for empty values and technical placeholders. */
export function resolveGreetingName(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim()
  if (!name || NAME_PLACEHOLDER.test(name) || NAME_INVALID_CHARS.test(name)) return null
  return name
}

// Same behaviour in every runtime: the paid trial Zoom offer is shown only
// when explicitly enabled, never by NODE_ENV.
function isTrialZoomOfferEnabled(): boolean {
  return process.env.TRIAL_ZOOM_ENABLED === 'true'
}

function headerSection(user: StartUserSnapshot): string | null {
  return resolveGreetingName(user.firstName)
}

/**
 * Native Telegram entry cards for users who already have an active Focus/Zoom
 * path. They intentionally reuse the canonical calendar URL and mentor
 * continuation callback; no product state is created or inferred here.
 */
export function buildVerifiedStartEntryMessages(
  user: Pick<StartUserSnapshot, 'lifecycleState' | 'hasActiveZoomAccess'>,
): StartEntryMessage[] {
  if (
    user.hasActiveZoomAccess === false ||
    (user.lifecycleState !== 'FOCUS_PAID' && user.lifecycleState !== 'ZOOM_MEMBER')
  ) {
    return []
  }

  return [
    {
      photo: resolveTelegramWebappUrl('/images/telegram-start/starway-zoom-calendar.png'),
      text: joinBlocks([
        bold('ТВІЙ ZOOM-КАЛЕНДАР'),
        'Календар Zoom — частина твого робочого простору STARWAY. Переглядай розклад і записуйся відповідно до свого доступу.',
      ]),
      buttons: [[{
        text: 'ВІДКРИТИ ZOOM-КАЛЕНДАР',
        web_app: { url: buildZoomCalendarUrl() },
      }]],
    },
    {
      photo: resolveTelegramWebappUrl('/images/telegram-start/starway-ai-coach.png'),
      text: joinBlocks([
        bold('AI-КОУЧ STARWAY'),
        'Продовжуй роботу над своїм фокусом, цілями та наступними діями у STARWAY.',
      ]),
      buttons: [[{
        text: 'ПРОДОВЖИТИ В TELEGRAM',
        callback_data: 'continue_ai_mentor',
      }]],
    },
  ]
}

async function resolveCompletedUserHome(
  user: StartUserSnapshot,
  input?: {
    accessState?: Awaited<ReturnType<typeof getUserAccessState>> | null
  },
): Promise<HomeMessagePayload | null> {
  const progress = await loadAbTestProgress(user.id).catch(() => null)

  const resultKey = progress?.status === 'completed'
    ? resolveCanonicalResultKey(progress.result_key)
    : user.lifecycleState === 'FOCUS_PAID' || user.lifecycleState === 'ZOOM_MEMBER'
      ? resolveCanonicalResultKey(user.testResultType)
      : null

  if (!resultKey) {
    return null
  }

  const result = getAbTestResultDefinition(resultKey)
  const greetingName = resolveGreetingName(user.firstName)
  const diagnosticText = interpolateFirstName(result.msg1, greetingName)

  const resolvedAccessState = input && 'accessState' in input
    ? input.accessState ?? null
    : await getUserAccessState(user.id).catch(() => null)

  const greeting = greetingName
    ? `${escapeTelegramHtml(greetingName)}, рада бачити тебе знову.`
    : 'Рада бачити тебе знову.'

  const hasZoomAccess =
    resolvedAccessState?.state === 'PREMIUM'
    || resolvedAccessState?.state === 'FOCUS_ACTIVE'
    || resolvedAccessState?.state === 'FREE_WEEK1'

  const previewZoomCalendarButtons = buildPreviewZoomCalendarButtons({
    resultKey,
    zoomCalendarUrl: buildZoomCalendarUrl(),
  })

  if (!resolvedAccessState?.hasFocus) {
    const paymentContext = resolvedAccessState
      ? await Promise.all([
          prisma.productSubscription.findFirst({
            where: { userId: user.id, product: { code: { equals: 'focus', mode: 'insensitive' } } },
            select: { status: true, paidAt: true, expiresAt: true, amount: true },
          }),
          prisma.paymentLog.findFirst({
            where: { userId: user.id, status: { in: ['PENDING', 'SUCCESS'] }, OR: [
              { orderReference: { startsWith: 'focus_' } },
              { metadata: { path: ['productId'], equals: 'focus' } },
            ] },
            orderBy: { createdAt: 'desc' },
            select: { status: true, processedAt: true, createdAt: true },
          }),
          prisma.checkoutSession.findFirst({
            where: { userId: user.id, productCode: 'focus', status: { in: ['CREATED', 'OPENED', 'PROCESSING'] }, expiresAt: { gt: new Date() }, invalidatedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { status: true, createdAt: true },
          }),
        ]).catch(() => null)
      : null
    const [subscription, payment, checkout] = paymentContext ?? [null, null, null]
    const confirmedAwaitingActivation = payment?.status === 'SUCCESS' && payment.processedAt != null
      && (!subscription || (subscription.expiresAt != null && payment.createdAt > subscription.expiresAt))
    const paymentUnsettled = payment?.status === 'PENDING' || Boolean(checkout)
    const expiredPurchase = resolvedAccessState?.state === 'NO_ACCESS'
      && subscription?.paidAt != null && Number(subscription.amount) > 0
      && subscription.expiresAt != null && subscription.expiresAt.getTime() <= Date.now()
    if (!paymentContext || confirmedAwaitingActivation || paymentUnsettled || expiredPurchase) {
      const journeyUrl = getTelegramAppUrl('/miniapp/profile?panel=journey')
      const message = !paymentContext
        ? 'Зараз не вдалося перевірити стан доступу.'
        : confirmedAwaitingActivation
          ? 'Оплату підтверджено. Доступ ще активується.'
          : paymentUnsettled
            ? 'Статус оплати уточнюється.'
            : `Твій доступ до ФОКУС завершився ${formatAccessDate(subscription!.expiresAt!)}. Ти можеш продовжити підписку.`
      return {
        text: joinBlocks([
          bold('STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР'),
          `Минулого разу твій тест показав <b>${result.title}</b>:`,
          diagnosticText,
          message,
        ]),
        buttons: [
          [journeyUrl
            ? { text: 'МІЙ ШЛЯХ', web_app: { url: journeyUrl } }
            : { text: 'МІЙ ШЛЯХ', callback_data: 'return_main_menu' }],
          [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
          ...(expiredPurchase && !paymentUnsettled && !confirmedAwaitingActivation
            ? [[{ text: 'ПРОДОВЖИТИ ПІДПИСКУ', callback_data: 'open_focus_payment' }]]
            : []),
        ],
      }
    }
  }

  if (user.lifecycleState === 'TEST_DONE' && !resolvedAccessState?.hasFocus) {
    return {
      text: joinBlocks([
        bold('STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР'),
        `Минулого разу твій тест показав <b>${result.title}</b>:`,
        diagnosticText,
        resolveAccessStatusText({ state: resolvedAccessState }),
        'Твій результат тесту збережено. Щоб розпочати програму «ФОКУС», обери формат участі.',
      ]),
      buttons: [
        [(() => {
          const journeyUrl = getTelegramAppUrl('/miniapp/profile?panel=journey')
          return journeyUrl
            ? { text: 'МІЙ ШЛЯХ', web_app: { url: journeyUrl } }
            : { text: 'МІЙ ШЛЯХ', callback_data: 'return_main_menu' }
        })()],
        ...previewZoomCalendarButtons.flatMap((row) => row.map((button) => [button])),
        ...(isTrialZoomOfferEnabled()
          ? [[{
              text: telegramContentRegistry.buttons.trialZoom,
              callback_data: 'trial_zoom',
            }]]
          : []),
      ],
    }
  }

  if (!hasZoomAccess) {
    return {
      text: joinBlocks([
        bold('STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР'),
        'Твій результат тесту збережено. Наступний крок — обрати формат, у якому ти продовжиш роботу.',
        'Після активації ФОКУСУ відкриються практики та запис через календар Zoom.',
      ]),
      buttons: [
        [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
        ...previewZoomCalendarButtons,
        ...(isTrialZoomOfferEnabled()
          ? [[{
              text: telegramContentRegistry.buttons.trialZoom,
              callback_data: 'trial_zoom',
            }]]
          : []),
      ],
    }
  }

  const upcomingZoom = await getUpcomingZoomBookingView(user.id).catch(() => null)
  const bookedUpcoming = upcomingZoom?.isMyBooking === true
  const currentStateText = bookedUpcoming
    ? 'Ти вже перейшла від результату до Zoom-практики і записалась на найближчу зустріч.'
    : 'Ти вже перейшла від результату до Zoom-практики і зараз можеш обрати найближчу зустріч.'
  const zoomStatusLines = resolveZoomStatusText({ upcomingZoom })
  const nextStepText = bookedUpcoming
    ? '<b>Наступний крок:</b> відкрий деталі найближчої Zoom-практики і продовжуй з тієї точки, де зупинилась.'
    : '<b>Наступний крок:</b> обери найближчу Zoom-практику і запишись.'

  return {
    text: [
      greeting,
      '',
      bold('STARWAY — ТВІЙ РОБОЧИЙ ПРОСТІР'),
      'Тут збережено твій результат, фокус і наступні дії. Zoom-практика — одна з частин роботи.',
      '',
      `Минулого разу твій тест показав <b>${result.title}</b>:`,
      '',
      diagnosticText,
      '',
      currentStateText,
      '',
      resolveAccessStatusText({ state: resolvedAccessState }),
      '',
      ...zoomStatusLines,
      '',
      nextStepText,
    ].join('\n'),
    buttons: resolvedAccessState?.hasFocus
      ? [
          ...(buildCanonicalResultKeyboard({
            resultKey,
            hasFocus: true,
            isMyBooking: bookedUpcoming,
            zoomCalendarUrl: buildZoomCalendarUrl(),
          }).inline_keyboard as StartMessagePayload['buttons']),
          [(() => {
            const journeyUrl = getTelegramAppUrl('/miniapp/profile?panel=journey')
            return journeyUrl
              ? { text: 'МІЙ ШЛЯХ', web_app: { url: journeyUrl } }
              : { text: 'МІЙ ШЛЯХ', callback_data: 'return_main_menu' }
          })()],
          [{ text: 'МІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }],
        ]
      : previewZoomCalendarButtons,
  }
}

async function resolveBodySection(
  user: StartUserSnapshot,
  ctx: StartContext,
  input?: {
    accessState?: Awaited<ReturnType<typeof getUserAccessState>> | null
  },
): Promise<HomeMessagePayload> {
  void ctx

  const completedUserHome = await resolveCompletedUserHome(user, input)
  if (completedUserHome) {
    return completedUserHome
  }

  switch (user.lifecycleState) {
    case 'NEW_USER': {
      const payload = welcomeMessage()
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'TEST_NOT_STARTED': {
      const payload = testNotStartedMessage({ escalated: false })
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'TEST_IN_PROGRESS': {
      const hoursSince = getHoursSince(user.updatedAt)
      const hasExistingResult = Boolean(user.testResultType)
      if (hoursSince > 168) {
        const staleButtons: Array<Array<{ text: string; callback_data: string }>> = [
          [
            { text: 'ПРОДОВЖИТИ', callback_data: 'ab_test:resume' },
            { text: 'ПОЧАТИ ЗАНОВО', callback_data: 'ab_test:restart' },
          ],
        ]
        if (hasExistingResult) {
          staleButtons.push([{ text: 'МІЙ ПОПЕРЕДНІЙ РЕЗУЛЬТАТ', callback_data: 'ab_test:show_result' }])
        }
        return {
          text: 'Ти вже починала тест, але пройшло більше тижня.\n\nВідповіді можуть бути неактуальні.',
          buttons: staleButtons,
        }
      }
      const payload = testInProgressMessage({ r3: hoursSince > 4, hasExistingResult })
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'TEST_DONE': {
      const payload = testDoneMessage()
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'OFFER_SHOWN': {
      const payload = offerShownMessage()
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'FOCUS_PAID': {
      return zoomSection(user.id)
    }
    case 'ZOOM_MEMBER': {
      const payload = await zoomMemberMessage(user.id)
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'POST_ZOOM_1': {
      const payload = postZoom1Message(user.id)
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'UPSELL': {
      const payload = upsellMessage(user.id)
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    case 'EXPIRED': {
      const payload = expiredMessage()
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
    default: {
      const payload = welcomeMessage()
      return { text: payload.text, buttons: payload.reply_markup.inline_keyboard }
    }
  }
}

export async function buildHomeScreen(
  user: StartUserSnapshot,
  ctx: StartContext,
  input?: {
    accessState?: Awaited<ReturnType<typeof getUserAccessState>> | null
  },
): Promise<{
  text: string
  reply_markup: { inline_keyboard: StartMessagePayload['buttons'] }
  parseMode?: 'HTML'
  digestText?: string
}> {
  const header = headerSection(user)
  const body = await resolveBodySection(user, ctx, input)
  const hasPersonalGreeting =
    body.text.startsWith('Вітаю') ||
    body.text.includes('рада бачити тебе знову.') ||
    body.digestText?.startsWith('Вітаю')
  return {
    text: header && !hasPersonalGreeting ? `${header}\n\n${body.text}` : body.text,
    reply_markup: { inline_keyboard: body.buttons },
    digestText: body.digestText,
    parseMode: 'HTML',
  }
}
