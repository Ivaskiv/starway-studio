import { describe, expect, it } from 'vitest'
import { describeWheel } from '../../../../src/modules/wheel/insights.js'
import { WHEEL_SPHERES } from '../../../../src/modules/wheel/types.js'

describe('wheel insights', () => {
  it('states only facts from the scores: no plan, profile or forecast', () => {
    const scores = WHEEL_SPHERES.map((categoryId, i) => ({ categoryId, score: [5, 6, 3, 7, 8, 4, 5, 6][i] }))
    expect(describeWheel(scores, scores[2], scores[4])).toEqual({
      analysis: 'Сфера фокусу — Свобода/Час. Більше уваги варто приділити сфері «Відносини».',
      diagnosis: 'Найнижча оцінка: «Відносини», 3 з 10. Найвища: «Свобода/Час», 8 з 10. Різниця між ними: 5 балів.',
    })
  })
})
