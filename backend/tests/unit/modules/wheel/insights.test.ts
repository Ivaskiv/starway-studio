import { describe, expect, it } from 'vitest'
import { analyzeWheelScores } from '../../../../src/modules/wheel/insights.js'
import { WHEEL_SPHERES } from '../../../../src/modules/wheel/types.js'

const wheel = (values: number[]) => WHEEL_SPHERES.map((categoryId, i) => ({ categoryId, score: values[i] }))

describe('wheel analysis', () => {
  it('reads the wheel as a coach does: shape, support, attention, choice of focus', () => {
    const parts = analyzeWheelScores(wheel([5, 6, 3, 7, 8, 4, 5, 6]))
    expect(parts.map(part => part.title)).toEqual(['Загальна картина', 'На що можна спертися', 'Де зараз найменше наповнення', 'Вибір фокусу'])
    expect(parts[0].text).toBe('Колесо нерівне: одні сфери наповнені більше, ніж інші. Середній бал 5,5 з 10. Між найвищою та найнижчою оцінкою 5 балів.')
    expect(parts[1].text).toBe('Найвищі оцінки: «Свобода/Час» (8).')
    expect(parts[2].text).toBe("Найнижча оцінка: «Відносини» (3). Поруч: «Гроші» (5), «Духовність» (4), «Здоров'я» (5).")
    expect(parts[2].question).toContain('Чому саме 3, а не 1?')
    expect(parts.every(part => part.question?.endsWith('?'))).toBe(true)
    expect(JSON.stringify(parts)).not.toMatch(/\bAI\b|mind|finance/)
  })
  it('compares with the previous wheel without judging the change', () => {
    const last = analyzeWheelScores(wheel([5, 6, 5, 7, 8, 4, 5, 5]), { scores: wheel([5, 6, 3, 7, 8, 4, 5, 6]), createdAt: new Date('2026-12-01T10:00:00Z') }).at(-1)
    expect(last?.title).toBe('Зміни від 01.12.2026')
    expect(last?.text).toBe('Зросли: «Відносини» (+2). Знизилися: «Розвиток» (−1). Різниця між сферами: було 5, стало 4.')
  })
  it('does not name weak or strong spheres when all scores are equal', () => {
    expect(analyzeWheelScores(wheel(Array(8).fill(6))).map(part => part.title)).toEqual(['Загальна картина'])
  })
})
