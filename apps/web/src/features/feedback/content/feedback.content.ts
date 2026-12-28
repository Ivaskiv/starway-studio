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
  textPlaceholder: 'Що саме варто змінити чи додати?',
  hintRequired: 'Напиши кілька слів, так ми зрозуміємо, що покращити.',
  hintOptional: 'За бажанням.',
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
