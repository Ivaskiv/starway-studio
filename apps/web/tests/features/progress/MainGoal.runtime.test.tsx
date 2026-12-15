// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ mainGoalId: 'b' as string | null, mutation: vi.fn() }))
vi.mock('@/features/web-map/services/web-map.api', () => ({
  useGetWebMapQuery: () => ({ data: { status: 'active', mainGoalId: state.mainGoalId } }),
  useCreateWebMapGoalMutation: () => [state.mutation, {}],
  useEditWebMapGoalMutation: () => [state.mutation, {}],
  useDeleteWebMapGoalMutation: () => [state.mutation, { reset: vi.fn() }],
  useSetPrimaryGoalMutation: () => [state.mutation, {}],
  useUpdateGoalProgressMutation: () => [state.mutation, {}],
}))

describe('main goal API identity in the actual goal cards', () => {
  it('uses the selected ID, styles exactly one first card and respects a cleared selection', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const base = { order: 0, sphere: 'custom', actions: ['Крок'], progress: 35, status: 'active' as const }
    const goals = [{ ...base, id: 'a', title: 'Інша ціль', isMain: false }, { ...base, id: 'b', title: 'Обрана ціль', isMain: false }]
    const container = document.createElement('div'), root = createRoot(container)
    state.mainGoalId = 'b'
    await act(async () => root.render(createElement(GoalsTab, { goals, compact: true })))
    const first = container.querySelector('[aria-label="Ціль 1"]')?.closest('button')?.parentElement?.parentElement
    expect(first?.textContent).toContain('Обрана ціль')
    expect(first?.className).toContain('border-amber-400/60')
    expect(first?.querySelector('svg.lucide-crown')?.getAttribute('class')).toContain('!stroke-amber-400')
    expect(first?.querySelector('progress')?.getAttribute('class')).toContain('[&::-webkit-progress-value]:!bg-amber-400')
    expect(container.textContent?.match(/ГОЛОВНА ЦІЛЬ РОКУ/g)).toHaveLength(1)
    expect(container.textContent?.match(/Обрана ціль/g)).toHaveLength(1)
    expect(container.textContent).not.toContain('ОБРАТИ ГОЛОВНУ ЦІЛЬ')
    expect(container.querySelectorAll('[aria-label^="Видалити ціль"] svg')).toHaveLength(2)
    for (const icon of container.querySelectorAll('[aria-label^="Видалити ціль"] svg')) {
      expect(icon.getAttribute('class')).toContain('!text-red-500')
      expect(icon.getAttribute('class')).toContain('!stroke-red-500')
    }
    await act(async () => (first?.querySelector('[aria-label^="Редагувати ціль"]') as HTMLButtonElement).click())
    const stepTrash = container.querySelector('[aria-label="Видалити крок 1"] svg')
    expect(stepTrash?.getAttribute('class')).toContain('!text-red-500')
    expect(stepTrash?.getAttribute('class')).toContain('!stroke-red-500')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'СКАСУВАТИ')!.click())
    state.mainGoalId = null
    await act(async () => root.render(createElement(GoalsTab, { goals: [{ ...goals[0], isMain: true }, goals[1]], compact: true })))
    expect(container.textContent).not.toContain('ГОЛОВНА ЦІЛЬ РОКУ')
    expect(container.textContent).toContain('ОБРАТИ ГОЛОВНУ ЦІЛЬ')
    await act(async () => root.unmount())
  })
})
