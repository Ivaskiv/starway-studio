import { describe, expect, it } from 'vitest'

import { absystemContent } from '../../../../src/products/absystem/config/content.ts'

describe('winback copy', () => {
  it('has no AI mentions, gendered forms or emoji in any step', () => {
    const { WINBACK_3D, WINBACK_7D, WINBACK_14D } = absystemContent.WINBACK
    const steps = [WINBACK_3D, WINBACK_7D(4, 6), WINBACK_14D]
    for (const step of steps) {
      const text = `${step.title} ${step.text} ${step.cta}`
      expect(text).not.toMatch(/\bAI\b|ШІ|зібрала|пройшла|зафіксувала|готова/)
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u)
    }
    expect(steps.map(step => step.cta)).toEqual(['Повернути доступ', 'Повернути доступ', 'Повернути доступ'])
  })
})
