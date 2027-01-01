import { describe, expect, it } from 'vitest'

import { buildWheelAnalysis } from '@/features/wheel/content/wheelAnalysis'
import { WHEEL_SPHERE_IDS } from '@/features/wheel/types/wheel.types'

const wheel = (values: number[]) => WHEEL_SPHERE_IDS.map((categoryId, index) => ({ categoryId, score: values[index] }))

describe('wheel analysis', () => {
  it('records only the lowest and highest scores and the gap', () => {
    expect(buildWheelAnalysis(wheel([5, 6, 3, 7, 8, 4, 5, 6]))).toEqual([
      { title: 'Найнижча оцінка', text: '«Відносини», 3 з 10' },
      { title: 'Найвища оцінка', text: '«Свобода», 8 з 10' },
      { title: 'Різниця між сферами', text: '5 балів' },
    ])
  })
  it('names every sphere that shares the lowest score', () => {
    expect(buildWheelAnalysis(wheel([3, 6, 3, 7, 5, 4, 5, 6]))[0].text).toBe('«Гроші», «Відносини», 3 з 10')
  })
  it('does not invent a weak sphere when all scores are equal', () => {
    expect(buildWheelAnalysis(wheel(Array(8).fill(6)))).toEqual([{ title: 'Різниця між сферами', text: 'Усі сфери мають однакову оцінку: 6 з 10.' }])
  })
})
