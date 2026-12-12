// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/features/vision/components/GoalCard', () => ({ GoalCard: ({ goal }: any) => <div>{goal.title}</div> }))
const createGoal = vi.hoisted(() => vi.fn())
vi.mock('@/features/web-map/services/web-map.api', () => ({ useCreateWebMapGoalMutation: () => [createGoal, { isLoading: false, isError: false }] }))

describe('compact annual goals', () => {
  it('shows five saved goals and keeps the remainder accessible', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goals = Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, title: `Мета ${i}`, order: i, isMain: false, sphere: 'mind', actions: [], progress: i === 0 ? 100 : 0, status: 'active' as const }))
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals, compact: true })))
    expect(container.textContent).toContain('1/7')
    expect(container.textContent).toContain('Мета 4')
    expect(container.textContent).not.toContain('Мета 5')
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'УСІ ЦІЛІ ТА ДІЇ')!.click())
    expect(container.textContent).toContain('Мета 6')
    await act(async () => root.unmount())
  })

  it('posts a valid new goal once and keeps the add CTA hidden at the five-goal limit', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    createGoal.mockReturnValue({ unwrap: () => Promise.resolve({ id: 'new-goal' }) })
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goals = Array.from({ length: 3 }, (_, i) => ({ id: `${i}`, title: `Мета ${i}`, order: i, isMain: false, sphere: 'mind', actions: [], progress: 0, status: 'active' as const }))
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals, compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ДОДАТИ ЦІЛЬ')!.click())
    const inputs = [...container.querySelectorAll('input')] as HTMLInputElement[]
    await act(async () => {
      const values = ['Досягти 60 000 грн щомісячного доходу', 'Визначити пропозицію', 'Провести 10 розмов', 'Щотижня вимірювати дохід']
      inputs.forEach((input, index) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(input, values[index])
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    })
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗБЕРЕГТИ ЦІЛЬ')!.click())
    expect(createGoal).toHaveBeenCalledWith(expect.objectContaining({ title: 'Досягти 60 000 грн щомісячного доходу', actions: ['Визначити пропозицію', 'Провести 10 розмов', 'Щотижня вимірювати дохід'] }))
    await act(async () => root.render(createElement(GoalsTab, { goals: Array.from({ length: 5 }, (_, i) => ({ ...goals[0], id: `full-${i}` })), compact: true })))
    expect(container.textContent).not.toContain('ДОДАТИ ЦІЛЬ')
    await act(async () => root.unmount())
  })

  it('explains persisted goal progress with current counts and closes without changing the list', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goals = [
      { id: 'done', title: 'Завершена ціль', order: 0, isMain: false, sphere: 'mind', actions: [], progress: 100, status: 'completed' as const },
      { id: 'partial', title: 'Часткова ціль', order: 1, isMain: false, sphere: 'mind', actions: [], progress: 50, status: 'active' as const },
      { id: 'new', title: 'Нова ціль', order: 2, isMain: false, sphere: 'mind', actions: [], progress: 0, status: 'active' as const },
    ]
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals, compact: true })))
    const trigger = container.querySelector('[aria-label="ЯК РАХУЄТЬСЯ ПРОГРЕС"]') as HTMLButtonElement
    expect(trigger).not.toBeNull()
    expect(trigger.className).toContain('h-11')
    expect(container.textContent).toContain('1/3')
    await act(async () => trigger.click())
    expect(document.body.textContent).toContain('ЯК РАХУЄТЬСЯ ПРОГРЕС')
    expect(document.body.textContent).toContain('1/3 означає: із 3 річних цілей 1 позначено як повністю завершені.')
    expect(document.body.textContent).toContain('50% — зафіксовано частковий прогрес.')
    expect(document.body.textContent).toContain('Виконання щоденної дії не означає автоматичного завершення річної цілі.')
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(document.body.textContent).not.toContain('ПРОГРЕС ОКРЕМОЇ ЦІЛІ')
    expect(container.textContent).toContain('Завершена ціль')
    expect(container.textContent).toContain('Часткова ціль')
    expect(container.textContent).toContain('Нова ціль')
    await act(async () => root.unmount())
  })
})
