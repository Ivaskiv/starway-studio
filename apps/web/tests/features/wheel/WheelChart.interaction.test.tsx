// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { WHEEL_CATEGORIES } from '@/features/wheel/types/wheel.types'
import { WheelChart } from '@/features/wheel/components/WheelChart'

describe('Wheel chart sector details', () => {
  it('opens the selected saved sphere and its score without fabricated recommendations', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const scores = WHEEL_CATEGORIES.map((category, index) => ({ categoryId: category.id, score: index + 1 }))
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(createElement(WheelChart, { scores, size: 320, responsive: true, showInsights: false, showDetails: true } as any)))
    const sectors = container.querySelectorAll('[data-wheel-sector]')
    expect(sectors).toHaveLength(8)
    for (let index = 0; index < scores.length; index++) {
      await act(async () => sectors[index].dispatchEvent(new MouseEvent('click', { bubbles: true })))
      const popup = container.querySelector('[data-wheel-popup]')
      expect(popup?.textContent).toContain(WHEEL_CATEGORIES[index].nameUk)
      expect(popup?.textContent).toContain(String(scores[index].score))
      expect(popup?.textContent).not.toContain('ЩО ЗРОБИТИ')
    }
    await act(async () => sectors[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(container.querySelector('[data-wheel-popup]')?.textContent).toContain(WHEEL_CATEGORIES[0].nameUk)
    await act(async () => root.unmount())
  })
  it('preserves existing desktop hover recommendations', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const scores = WHEEL_CATEGORIES.map((category, index) => ({ categoryId: category.id, score: index + 1 }))
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(WheelChart, { scores, size: 380 })))
    const sector = container.querySelector('path.cursor-pointer')!
    await act(async () => sector.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })))
    expect(container.querySelector('[data-wheel-popup]')?.textContent).toContain('ЩО ЗРОБИТИ')
    await act(async () => root.unmount())
  })
})
