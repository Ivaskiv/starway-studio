import { describe, expect, it } from 'vitest'
import {
  feedbackScreenFromPath,
  FEEDBACK_CATEGORIES,
  FEEDBACK_COPY,
  FEEDBACK_OUTCOME_TEXT,
  feedbackOutcomeFromStatus,
  isFeedbackDraftValid,
  resolveFeedbackCategory,
  isTextRequired,
} from './feedback.content'

const draft = (rating: number, category: 'CHANGE' | null, text: string) => ({ rating, category, text })

describe('feedback draft validation', () => {
  it.each([
    ['no rating', draft(0, 'CHANGE', 'Складно знайти розділ')],
    ['rating above 5', draft(6, 'CHANGE', 'Складно знайти розділ')],
    ['fractional rating', draft(4.5, 'CHANGE', '')],
    ['no category', draft(5, null, '')],
    ['low rating without text', draft(2, 'CHANGE', '')],
    ['low rating with a too short text', draft(3, 'CHANGE', '  ab  ')],
    ['text over the limit', draft(5, 'CHANGE', 'x'.repeat(2001))],
  ])('is invalid: %s', (_name, value) => {
    expect(isFeedbackDraftValid(value)).toBe(false)
  })

  it.each([
    ['high rating without text', draft(5, 'CHANGE', '')],
    ['rating 4 without text', draft(4, 'CHANGE', '   ')],
    ['rating 3 with text', draft(3, 'CHANGE', 'Складно знайти розділ')],
    ['rating 1 with text', draft(1, 'CHANGE', 'Не працює кнопка')],
  ])('is valid: %s', (_name, value) => {
    expect(isFeedbackDraftValid(value)).toBe(true)
  })

  it('requires text only for ratings 1 to 3', () => {
    expect([1, 2, 3, 4, 5].map(isTextRequired)).toEqual([true, true, true, false, false])
  })
})

describe('feedback outcomes', () => {
  it('maps responses to the approved messages', () => {
    expect(FEEDBACK_OUTCOME_TEXT[feedbackOutcomeFromStatus(null, 5)]).toBe('Дякуємо! Відгук передано коучу.')
    expect(FEEDBACK_OUTCOME_TEXT[feedbackOutcomeFromStatus(null, 2)]).toBe(
      'Дякуємо за відвертість. Коуч прочитає відгук і за потреби напише тобі.',
    )
    expect(FEEDBACK_OUTCOME_TEXT[feedbackOutcomeFromStatus(409, 4)]).toBe(
      'Сьогодні відгук уже надіслано. Наступний можна буде залишити завтра.',
    )
    expect(FEEDBACK_OUTCOME_TEXT[feedbackOutcomeFromStatus(500, 4)]).toBe('Не вдалося надіслати. Спробуй ще раз.')
    expect(FEEDBACK_OUTCOME_TEXT[feedbackOutcomeFromStatus(0, 4)]).toBe(FEEDBACK_COPY.error)
  })

  it('keeps the category codes in sync with the backend', () => {
    expect(FEEDBACK_CATEGORIES.map(item => item.code)).toEqual(['CHANGE', 'ADD', 'BUG', 'GOOD'])
  })
})

describe('feedbackScreenFromPath', () => {
  it('builds an API-safe slug from a route', () => {
    expect(feedbackScreenFromPath('/dashboard/admin/feedback')).toBe('dashboard-admin-feedback')
    expect(feedbackScreenFromPath('/miniapp/zoom-calendar?x=1')).toBe('miniapp-zoom-calendar-x-1')
  })

  it('falls back to home and never exceeds the API limit', () => {
    expect(feedbackScreenFromPath('/')).toBe('home')
    const long = feedbackScreenFromPath(`/${'a'.repeat(80)}/b`)
    expect(long.length).toBeLessThanOrEqual(40)
    expect(long).toMatch(/^[a-z0-9_-]{1,40}$/)
  })
})

describe('high rating', () => {
  it.each([4, 5])('rating %i is sent with or without a comment and a topic', rating => {
    const category = resolveFeedbackCategory(rating, null)
    expect(category).toBe('GOOD')
    for (const text of ['', 'ок', 'Дуже зручно']) expect(isFeedbackDraftValid({ rating, category, text })).toBe(true)
    expect(resolveFeedbackCategory(rating, 'ADD')).toBe('ADD')
  })

  it('still asks for a topic when something is inconvenient', () => {
    for (const rating of [0, 1, 3]) expect(resolveFeedbackCategory(rating, null)).toBeNull()
  })
})
