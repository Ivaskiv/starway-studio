import { describe, expect, it } from 'vitest'

import { absystemContent } from '../../../../src/products/absystem/config/content.js'
import { GUIDE_FIRST_GREETING, GUIDE_NAME } from '../../../../src/products/absystem/config/flow.js'

describe('first-time /start guide greeting', () => {
  it('greets as the guide, points to the 8-question test and keeps the test CTA', () => {
    expect(absystemContent.START_FLOWS.FIRST_TIME_USER.text).toBe(GUIDE_FIRST_GREETING)
    expect(GUIDE_FIRST_GREETING).toContain(GUIDE_NAME)
    expect(GUIDE_FIRST_GREETING).toContain('8 запитань')
    expect(absystemContent.START_FLOWS.FIRST_TIME_USER.cta).toBe('Почати тест')
  })

  it('has no AI mentions, no site links and no system wording', () => {
    expect(GUIDE_FIRST_GREETING).not.toMatch(/\bAI\b|\bШІ\b|штучн|https?:|системн/i)
  })
})
