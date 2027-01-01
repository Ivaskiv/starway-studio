import { describe, expect, it } from 'vitest'
import { describeWheel } from '../../../../src/modules/wheel/insights.js'
import { WHEEL_SPHERES } from '../../../../src/modules/wheel/types.js'

const wheel = (values: number[]) => WHEEL_SPHERES.map((categoryId, i) => ({ categoryId, score: values[i] }))
const previous = (values: number[], spheres = 8) => ({ id: 'old', createdAt: new Date('2026-12-01T10:00:00Z'), scores: wheel(values).slice(0, spheres) })

describe('wheel analysis', () => {
  it('names every sphere that shares the highest or the lowest score', () => {
    const { parts, analysis } = describeWheel(wheel([3, 8, 3, 7, 8, 4, 5, 6]))
    expect(parts?.map(part => part.title)).toEqual(['Загальна картина', 'Найвища оцінка', 'Найнижча оцінка'])
    expect(parts?.[0].text).toBe('Середня оцінка: 5,5 з 10. Твої оцінки помітно різняться: між найвищою і найнижчою 5 балів.')
    expect(parts?.[1].text).toBe('«Реалізація» (8), «Свобода» (8).')
    expect(parts?.[2].text).toBe("«Гроші» (3), «Відносини» (3). Поруч: «Духовність» (4), «Здоров'я» (5).")
    expect(analysis).toContain('Найнижча оцінка: «Гроші» (3), «Відносини» (3)')
    expect(JSON.stringify(parts)).not.toMatch(/\bAI\b|mind|finance|діагноз|проблем/i)
  })
  it('compares every sphere as before, after and change', () => {
    const { comparison } = describeWheel(wheel([5, 6, 5, 7, 8, 4, 5, 5]), previous([5, 6, 3, 7, 8, 4, 5, 6]))
    expect(comparison?.rows).toHaveLength(8)
    expect(comparison?.rows[0]).toEqual({ categoryId: 'finance', before: 5, after: 5, change: 0 })
    expect(comparison?.rows[2]).toEqual({ categoryId: 'relationships', before: 3, after: 5, change: 2 })
    expect(comparison?.rows[7]).toEqual({ categoryId: 'selfDevelopment', before: 6, after: 5, change: -1 })
  })
  it('does not compare a sphere that the older wheel did not have', () => {
    expect(describeWheel(wheel(Array(8).fill(5)), previous(Array(8).fill(4), 6)).comparison?.rows[7]).toEqual({ categoryId: 'selfDevelopment', before: null, after: 5, change: null })
  })
  it('has no comparison for the first wheel and never assigns a focus itself', () => {
    expect(describeWheel(wheel([5, 6, 3, 7, 8, 4, 5, 6]))).toMatchObject({ comparison: null, focusSphere: null })
  })
  it('does not name weak or strong spheres when all scores are equal', () => {
    expect(describeWheel(wheel(Array(8).fill(6))).parts?.map(part => part.title)).toEqual(['Загальна картина'])
  })
})
