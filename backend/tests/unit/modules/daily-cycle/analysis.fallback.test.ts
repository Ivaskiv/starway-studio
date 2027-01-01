import { describe, expect, it } from 'vitest'
import { buildFallbackDayAnalysis } from '../../../../src/modules/daily-cycle/analysis.fallback.js'

const base = {
  morning: { focus: 'Запустити STARWAY', goals: ['Запуск', 'Чеська'] },
  evening: { win: 'Склала план завершення' },
  tasks: [] as Array<{ text: string; completed: boolean }>,
}

describe('buildFallbackDayAnalysis', () => {
  it('uses the win of the day as the main point and carries unfinished work to tomorrow', () => {
    const result = buildFallbackDayAnalysis({
      ...base,
      tasks: [{ text: 'Чеська мова', completed: false }, { text: 'Наступні кроки', completed: true }],
    })
    expect(result?.main_insight).toBe('Склала план завершення')
    expect(result?.tomorrow?.[0]).toBe('Чеська мова')
    expect(result?.tomorrow).not.toContain('Наступні кроки')
  })

  it('falls back to open goals, then planned goals, then the focus; caps at three, no duplicates', () => {
    const result = buildFallbackDayAnalysis({
      ...base,
      goalsProgress: [
        { title: 'Запуск', progress: 40, status: 'ACTIVE' },
        { title: 'Готова ціль', progress: 100, status: 'COMPLETED' },
      ],
    })
    expect(result?.tomorrow).toEqual(['Запуск', 'Чеська', 'Запустити STARWAY'])
  })

  it('uses the morning focus when there is no win', () => {
    expect(buildFallbackDayAnalysis({ ...base, evening: {} })?.main_insight).toBe('Запустити STARWAY')
  })

  it('returns null when there is nothing real to show instead of inventing content', () => {
    expect(buildFallbackDayAnalysis({ morning: {}, evening: {}, tasks: [] })).toBeNull()
    expect(buildFallbackDayAnalysis({ morning: { focus: 'Фокус' }, evening: {}, tasks: [] })?.tomorrow).toEqual(['Фокус'])
    expect(buildFallbackDayAnalysis({ morning: {}, evening: { win: 'Перемога' }, tasks: [] })).toEqual({ main_insight: 'Перемога', tomorrow: [] })
    expect(buildFallbackDayAnalysis({ morning: {}, evening: { energy_in: 'Прогулянка' }, tasks: [] })?.main_insight).toBe('Прогулянка')
  })

  it('never contains system or AI wording', () => {
    const text = Object.values(buildFallbackDayAnalysis(base) ?? {}).flat().join(" ")
    expect(text).not.toMatch(/недоступн|не вдалос|помилк|\bAI\b|\bШІ\b/i)
  })
})
