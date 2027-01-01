import { describe, expect, it } from 'vitest'

import { buildWheelAnalysis } from '@/features/wheel/content/wheelAnalysis'
import { WHEEL_SPHERE_IDS } from '@/features/wheel/types/wheel.types'

const wheel = (values: number[]) => WHEEL_SPHERE_IDS.map((categoryId, index) => ({ categoryId, score: values[index] }))

describe('wheel analysis', () => {
  it('explains the saved scores: where to start, what to rely on, what comes next and one step', () => {
    const parts = buildWheelAnalysis(wheel([5, 6, 3, 7, 8, 4, 5, 6]))
    expect(parts.map(part => part.title)).toEqual(['Загальна картина', 'З чого почати', 'На що спертися', 'Що підтримати далі', 'Крок на цей тиждень'])
    expect(parts[1].text).toContain('«Відносини», 3 з 10')
    expect(parts[2].text).toContain('«Свобода», 8 з 10')
    expect(parts[3].text).toContain('«Гроші», «Духовність»')
    expect(parts.map(part => part.text).join(' ')).not.toMatch(/AI|mind|finance|relationships/)
  })
  it('does not invent a weak sphere when all scores are equal', () => {
    expect(buildWheelAnalysis(wheel(Array(8).fill(6))).map(part => part.title)).toEqual(['Загальна картина', 'Крок на цей тиждень'])
  })
})
