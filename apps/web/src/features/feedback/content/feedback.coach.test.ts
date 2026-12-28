import { describe, expect, it } from 'vitest'
import {
  feedbackCategoryLabel,
  feedbackRatingText,
  feedbackScreenLabel,
  feedbackStatusView,
  formatFeedbackWhen,
  nextCoachStatusAction,
  ratingTone,
} from './feedback.content'

describe('feedbackStatusView', () => {
  it('shows system states NEW and NOTIFIED as one new state', () => {
    expect(feedbackStatusView('NEW')).toEqual({ label: 'Нова', tone: 'new' })
    expect(feedbackStatusView('NOTIFIED')).toEqual({ label: 'Нова', tone: 'new' })
  })
  it('maps coach statuses', () => {
    expect(feedbackStatusView('IN_PROGRESS')).toEqual({ label: 'У роботі', tone: 'progress' })
    expect(feedbackStatusView('DONE')).toEqual({ label: 'Враховано', tone: 'done' })
  })
  it('treats an unknown status as new instead of hiding the feedback', () => {
    expect(feedbackStatusView('SOMETHING_ELSE').tone).toBe('new')
  })
})

describe('nextCoachStatusAction', () => {
  it('walks new → in progress → done and stops', () => {
    expect(nextCoachStatusAction('NEW')?.status).toBe('IN_PROGRESS')
    expect(nextCoachStatusAction('NOTIFIED')?.status).toBe('IN_PROGRESS')
    expect(nextCoachStatusAction('IN_PROGRESS')?.status).toBe('DONE')
    expect(nextCoachStatusAction('DONE')).toBeNull()
  })
})

describe('ratingTone', () => {
  it.each([
    [1, 'bad'],
    [2, 'bad'],
    [3, 'warn'],
    [4, 'good'],
    [5, 'good'],
  ])('rating %i is %s', (rating, tone) => {
    expect(ratingTone(rating)).toBe(tone)
  })
  it('formats the rating', () => {
    expect(feedbackRatingText(5)).toBe('5 з 5')
  })
})

describe('labels', () => {
  it('names known categories and falls back to the code', () => {
    expect(feedbackCategoryLabel('BUG')).toBe('Щось не працює')
    expect(feedbackCategoryLabel('OTHER')).toBe('OTHER')
  })
  it('names screens by slug and prefix, with a safe fallback', () => {
    expect(feedbackScreenLabel('miniapp-profile')).toBe('Профіль')
    expect(feedbackScreenLabel('miniapp-zoom-calendar')).toBe('Календар')
    expect(feedbackScreenLabel('miniapp-profile-edit')).toBe('Профіль')
    expect(feedbackScreenLabel('dashboard-admin-feedback')).toBe('Кабінет')
    expect(feedbackScreenLabel('unknown-screen')).toBe('Застосунок')
    expect(feedbackScreenLabel(null)).toBe('Застосунок')
  })
})

describe('formatFeedbackWhen', () => {
  const now = new Date(2026, 11, 28, 15, 0)
  it('shows the time for today', () => {
    expect(formatFeedbackWhen(new Date(2026, 11, 28, 9, 5).toISOString(), now)).toBe('09:05')
  })
  it('says yesterday across midnight, not by 24 hours', () => {
    expect(formatFeedbackWhen(new Date(2026, 11, 27, 23, 50).toISOString(), now)).toBe('вчора')
  })
  it('shows a date for older feedback', () => {
    expect(formatFeedbackWhen(new Date(2026, 11, 20, 12, 0).toISOString(), now)).toMatch(/20/)
  })
  it('returns an empty string for an invalid date', () => {
    expect(formatFeedbackWhen('not-a-date', now)).toBe('')
  })
})
