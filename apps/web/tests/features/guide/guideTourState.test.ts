import { describe, expect, it } from 'vitest'

import { ASSISTANT_TEXT, GUIDE_QUESTIONS, TOUR_STEPS } from '@/features/guide/content/tourContent'
import { isQuietStartScreen, resolveTourSave, shouldAutoOpenTour } from '@/features/guide/guideTourState'

describe('guide tour', () => {
  it('opens by itself once: only after progress loaded and while nothing is stored or it was only offered', () => {
    expect(shouldAutoOpenTour(false, undefined)).toBe(false)
    expect(shouldAutoOpenTour(true, undefined)).toBe(true)
    expect(shouldAutoOpenTour(true, 'OFFERED')).toBe(true)
    expect(shouldAutoOpenTour(true, 'OPEN')).toBe(false)
    expect(shouldAutoOpenTour(true, 'DISMISSED')).toBe(false)
    expect(shouldAutoOpenTour(true, 'DONE')).toBe(false)
  })

  it('starts by itself only on the plain calendar, never over a link from a reminder or a booking', () => {
    expect(isQuietStartScreen('/miniapp/zoom-calendar', '?zoomRole=user')).toBe(true)
    expect(isQuietStartScreen('/miniapp/zoom-calendar', '?intent=booking')).toBe(false)
    expect(isQuietStartScreen('/miniapp/zoom-calendar', '?sessionId=1')).toBe(false)
    expect(isQuietStartScreen('/miniapp/mentor', '')).toBe(false)
  })

  it('stores skip as dismissed, finish as done, steps as open, and never touches a finished tour', () => {
    expect(resolveTourSave(undefined, 'open', 0)).toEqual({ state: 'OPEN', step: 0 })
    expect(resolveTourSave('OPEN', 'next', 2)).toEqual({ state: 'OPEN', step: 2 })
    expect(resolveTourSave('OPEN', 'skip', 1)).toEqual({ state: 'DISMISSED', step: 1 })
    expect(resolveTourSave('OPEN', 'finish', 5)).toEqual({ state: 'DONE', step: 5 })
    expect(resolveTourSave('DONE', 'open', 0)).toBeNull()
    expect(resolveTourSave('DONE', 'skip', 3)).toBeNull()
  })

  it('has unique steps within the backend step limit and no AI or site wording', () => {
    expect(new Set(TOUR_STEPS.map(step => step.id)).size).toBe(TOUR_STEPS.length)
    expect(GUIDE_QUESTIONS.every(item => TOUR_STEPS.some(step => step.id === item.step))).toBe(true)
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(50)
    const shown = [TOUR_STEPS.map(step => [step.title, step.lines]), GUIDE_QUESTIONS, ASSISTANT_TEXT]
    expect(JSON.stringify(shown)).not.toMatch(/\bAI\b|\bШІ\b|штучн|https?:|сайт/i)
  })
})
