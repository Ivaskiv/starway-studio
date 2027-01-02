/**
 * In-app feedback: user-facing copy approved by the coach, plus the form rules.
 * The limits mirror backend/src/modules/feedback/feedback.service.ts.
 */
export const FEEDBACK_COPY = {
  entryButton: 'Залишити відгук',
  close: 'Закрити',
  launcher: 'Відгук',
  entrySub: 'Оцінка й побажання допоможуть зробити застосунок зручнішим.',
  title: 'Твій відгук',
  subtitle: 'Як тобі працюється в застосунку?',
  ratingLabels: ['Незручно', 'Є що виправити', 'Нормально', 'Добре', 'Дуже зручно'],
  categoryQuestion: 'Про що твій відгук?',
  textLabel: 'Розкажи докладніше',
  textLabelOptional: 'Коментар (необов’язково)',
  textPlaceholder: 'Що саме варто змінити чи додати?',
  textPlaceholderOptional: 'Що подобається або чого бракує?',
  hintRequired: 'Напиши кілька слів, так ми зрозуміємо, що покращити.',
  hintOptional: 'Можна надіслати й без коментаря.',
  notice: 'Відгук побачить коуч і команда Starway.',
  send: 'Надіслати відгук',
  successHigh: 'Дякуємо! Відгук передано коучу.',
  successLow: 'Дякуємо за відвертість. Коуч прочитає відгук і за потреби напише тобі.',
  dailyLimit: 'Сьогодні відгук уже надіслано. Наступний можна буде залишити завтра.',
  error: 'Не вдалося надіслати. Спробуй ще раз.',
} as const

export const FEEDBACK_CATEGORIES = [
  { code: 'CHANGE', label: 'Що змінити' },
  { code: 'ADD', label: 'Що додати' },
  { code: 'BUG', label: 'Щось не працює' },
  { code: 'GOOD', label: 'Усе добре' },
] as const

export type FeedbackCategoryCode = (typeof FEEDBACK_CATEGORIES)[number]['code']

export const FEEDBACK_RULES = {
  maxRating: 5,
  /** Ratings up to this value need a written comment. */
  textRequiredUpToRating: 3,
  /** Ratings up to this value get the softer thank-you message. */
  lowRatingUpTo: 2,
  minTextLength: 3,
  maxTextLength: 2000,
} as const

export interface FeedbackDraft {
  rating: number
  category: FeedbackCategoryCode | null
  text: string
}

export const isTextRequired = (rating: number): boolean =>
  rating >= 1 && rating <= FEEDBACK_RULES.textRequiredUpToRating

/** A high rating without a chosen topic means "all good", so nothing blocks sending it. */
export const resolveFeedbackCategory = (rating: number, category: FeedbackCategoryCode | null): FeedbackCategoryCode | null =>
  category ?? (rating > FEEDBACK_RULES.textRequiredUpToRating && rating <= FEEDBACK_RULES.maxRating ? 'GOOD' : null)

export function isFeedbackDraftValid(draft: FeedbackDraft): boolean {
  const { rating, category, text } = draft
  if (!Number.isInteger(rating) || rating < 1 || rating > FEEDBACK_RULES.maxRating) return false
  if (!category) return false
  const length = text.trim().length
  if (length > FEEDBACK_RULES.maxTextLength) return false
  return !isTextRequired(rating) || length >= FEEDBACK_RULES.minTextLength
}

export type FeedbackOutcome = 'success' | 'successLow' | 'dailyLimit' | 'error'

export function feedbackOutcomeFromStatus(status: number | null, rating: number): FeedbackOutcome {
  if (status === null) return rating <= FEEDBACK_RULES.lowRatingUpTo ? 'successLow' : 'success'
  return status === 409 ? 'dailyLimit' : 'error'
}

export const FEEDBACK_OUTCOME_TEXT: Record<FeedbackOutcome, string> = {
  success: FEEDBACK_COPY.successHigh,
  successLow: FEEDBACK_COPY.successLow,
  dailyLimit: FEEDBACK_COPY.dailyLimit,
  error: FEEDBACK_COPY.error,
}

export const FEEDBACK_SUMMARY_COPY = {
  title: 'Відгуки застосунку',
  subtitle: 'Оцінки й побажання користувачів за обраний період.',
  periods: [
    { days: 7, label: '7 днів' },
    { days: 30, label: '30 днів' },
    { days: 90, label: '90 днів' },
  ],
  total: 'Усього',
  average: 'Середня оцінка',
  ratings: 'Розподіл оцінок',
  categories: 'За категоріями',
  recent: 'Останні відгуки',
  empty: 'За цей період відгуків немає.',
  error: 'Не вдалося завантажити відгуки.',
  noAverage: '—',
} as const

/** Turns a route path into a screen slug accepted by the feedback API (`[a-z0-9_-]{1,40}`). */
export function feedbackScreenFromPath(pathname: string): string {
  const slug = pathname
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return slug || 'home'
}

/** Statuses as stored by the backend. NEW and NOTIFIED are system states shown to the coach as one. */
export type FeedbackStatusCode = 'NEW' | 'NOTIFIED' | 'IN_PROGRESS' | 'DONE'
export type FeedbackStatusTone = 'new' | 'progress' | 'done'

export const FEEDBACK_STATUS_VIEW: Record<FeedbackStatusCode, { label: string; tone: FeedbackStatusTone }> = {
  NEW: { label: 'Нова', tone: 'new' },
  NOTIFIED: { label: 'Нова', tone: 'new' },
  IN_PROGRESS: { label: 'У роботі', tone: 'progress' },
  DONE: { label: 'Враховано', tone: 'done' },
}

export function feedbackStatusView(status: string): { label: string; tone: FeedbackStatusTone } {
  return FEEDBACK_STATUS_VIEW[status as FeedbackStatusCode] ?? FEEDBACK_STATUS_VIEW.NEW
}

/** Statuses the coach can set from a card, in the order of the workflow. */
export const COACH_STATUS_ACTIONS = [
  { status: 'IN_PROGRESS', label: 'Взяти в роботу' },
  { status: 'DONE', label: 'Враховано' },
] as const

export type CoachSettableStatus = (typeof COACH_STATUS_ACTIONS)[number]['status']

/** The next step the coach can take for a given status; none once the feedback is done. */
export function nextCoachStatusAction(status: string): (typeof COACH_STATUS_ACTIONS)[number] | null {
  const view = feedbackStatusView(status)
  if (view.tone === 'new') return COACH_STATUS_ACTIONS[0]
  if (view.tone === 'progress') return COACH_STATUS_ACTIONS[1]
  return null
}

export type RatingTone = 'good' | 'warn' | 'bad'

export function ratingTone(rating: number): RatingTone {
  if (rating <= FEEDBACK_RULES.lowRatingUpTo) return 'bad'
  return rating === 3 ? 'warn' : 'good'
}

export const feedbackRatingText = (rating: number): string => `${rating} з ${FEEDBACK_RULES.maxRating}`

export const feedbackCategoryLabel = (code: string): string =>
  FEEDBACK_CATEGORIES.find((category) => category.code === code)?.label ?? code

/** Human names for screen slugs the clients send (see feedbackScreenFromPath). */
const SCREEN_LABELS: ReadonlyArray<readonly [prefix: string, label: string]> = [
  ['miniapp-profile', 'Профіль'],
  ['miniapp-zoom-calendar', 'Календар'],
  ['miniapp-library', 'Бібліотека'],
  ['miniapp-tracker', 'Трекер'],
  ['miniapp-ai', 'Ментор'],
  ['miniapp-focus', 'ФОКУС'],
  ['miniapp-home', 'Головна'],
  ['miniapp', 'Застосунок'],
  ['dashboard', 'Кабінет'],
  ['home', 'Головна'],
  ['profile', 'Профіль'],
]

export function feedbackScreenLabel(screen: string | null): string {
  if (!screen) return 'Застосунок'
  return SCREEN_LABELS.find(([prefix]) => screen === prefix || screen.startsWith(`${prefix}-`))?.[1] ?? 'Застосунок'
}

const MS_PER_DAY = 86_400_000

/** Calendar-day distance in the viewer's time zone: today and yesterday are named, older ones show a date. */
export function formatFeedbackWhen(iso: string, now: Date = new Date()): string {
  const created = new Date(iso)
  if (Number.isNaN(created.getTime())) return ''
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(created)) / MS_PER_DAY)
  const time = created.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (days <= 0) return time
  if (days === 1) return 'вчора'
  return created.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })
}

export const COACH_INBOX_COPY = {
  title: 'Сповіщення',
  subtitle: 'Відгуки клієнтів',
  needsAttention: 'Потребують уваги',
  totalFeedback: 'Усього відгуків',
  empty: 'Нових відгуків немає.',
  error: 'Не вдалося завантажити відгуки.',
  retry: 'Спробувати ще раз',
  loading: 'Завантажуємо відгуки…',
  statusError: 'Не вдалося змінити статус.',
  noText: 'Без коментаря',
  period: 'За 30 днів',
} as const

export const COACH_INBOX_PERIOD_DAYS = 30
