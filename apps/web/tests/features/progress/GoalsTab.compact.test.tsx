// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/features/vision/components/GoalCard', () => ({ GoalCard: ({ goal, onEdit, onDelete }: { goal: { title: string }; onEdit: () => void; onDelete: () => void }) => <div data-card>{goal.title}<button type="button" onClick={onEdit}>РЕДАГУВАТИ</button><button type="button" onClick={onDelete}>КОШИК</button></div> }))
const { createGoal, editGoal, removeGoal, setMain } = vi.hoisted(() => ({ createGoal: vi.fn(), editGoal: vi.fn(), removeGoal: vi.fn(), setMain: vi.fn() }))
vi.mock('@/features/web-map/services/web-map.api', () => ({ useCreateWebMapGoalMutation: () => [createGoal, { isLoading: false, isError: false }], useEditWebMapGoalMutation: () => [editGoal, {}], useDeleteWebMapGoalMutation: () => [removeGoal, { reset: vi.fn() }], useGetWebMapQuery: () => ({ data: { status: 'active' } }), useSetPrimaryGoalMutation: () => [setMain, {}] }))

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
    for (let i = 0; i < 3; i++) await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ДОДАТИ КРОК')!.click())
    const inputs = [...container.querySelectorAll('form input, form textarea')] as (HTMLInputElement | HTMLTextAreaElement)[]
    await act(async () => {
      const values = ['Досягти 60 000 грн щомісячного доходу', 'Визначити пропозицію', 'Провести 10 розмов', 'Щотижня вимірювати дохід']
      inputs.forEach((input, index) => {
        const setter = Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')?.set
        setter?.call(input, values[index])
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    })
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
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
  it('uses the same editor, preserves description, reorders steps and confirms deletion', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    editGoal.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    removeGoal.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goal = { id: 'g1', title: 'Стабілізувати сферу mind', order: 0, isMain: false, sphere: 'mind', description: '  Збережений опис  ', actions: ['Перший', 'Другий', 'Третій'], progress: 35, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals: [goal], compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'РЕДАГУВАТИ')!.click())
    expect(container.textContent).toContain('РЕДАГУВАТИ ЦІЛЬ')
    expect(container.textContent).toContain('Духовність · 35%')
    expect(container.querySelectorAll('textarea')).toHaveLength(3)
    expect(container.querySelector('form')?.textContent).not.toContain('ВИДАЛИТИ ЦІЛЬ')
    const save = [...container.querySelectorAll('button')].find(button => button.textContent === 'ЗБЕРЕГТИ ЦІЛЬ')!
    expect(save.disabled).toBe(true)
    await act(async () => (container.querySelector('[aria-label="Перемістити крок 2 вгору"]') as HTMLButtonElement).click())
    expect([...container.querySelectorAll('textarea')].map(input => input.value)).toEqual(['Другий', 'Перший', 'Третій'])
    expect(save.disabled).toBe(false)
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(editGoal).toHaveBeenCalledWith({ id: 'g1', title: 'Стабілізувати сферу «Духовність»', description: '  Збережений опис  ', actions: ['Другий', 'Перший', 'Третій'] })
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'РЕДАГУВАТИ')!.click())
    const remove = [...container.querySelectorAll('button')].find(button => button.textContent === 'КОШИК')!
    await act(async () => remove.click())
    expect(document.body.textContent).toContain('Видалити цю ціль?')
    await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent === 'СКАСУВАТИ')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(removeGoal).not.toHaveBeenCalled()
    await act(async () => remove.click())
    await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent === 'ВИДАЛИТИ')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(removeGoal).toHaveBeenCalledWith('g1')
    await act(async () => root.unmount())
  })
  it('retains all legacy steps and supports explicit removal and cancel', async () => {
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goal = { id: 'g2', title: 'Власна мета', order: 0, isMain: false, sphere: 'custom', actions: ['1', '2', '3', '4', '5', '6'], progress: 10, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals: [goal], compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'РЕДАГУВАТИ')!.click())
    expect(container.querySelectorAll('[data-goal-step]')).toHaveLength(6)
    expect(container.textContent).toContain('Збережено більше п’яти кроків')
    await act(async () => (container.querySelector('[aria-label="Видалити крок 6"]') as HTMLButtonElement).click())
    expect(container.querySelectorAll('[data-goal-step]')).toHaveLength(5)
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'СКАСУВАТИ')!.click())
    expect(container.querySelector('form')).toBeNull()
    await act(async () => root.unmount())
  })

  it('orders the main goal once, confirms its deletion and allows choosing another', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    removeGoal.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    setMain.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const base = { order: 0, sphere: 'mind', actions: [], progress: 10, status: 'active' as const }
    const goals = [{ ...base, id: 'a', title: 'Інша ціль', isMain: false }, { ...base, id: 'b', title: 'Головна ціль', isMain: true }]
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals, compact: true })))
    const cards = [...container.querySelectorAll('[data-card]')]
    expect(cards.map(card => card.textContent?.includes('Головна ціль'))).toEqual([true, false])
    await act(async () => (cards[0].querySelectorAll('button')[1] as HTMLButtonElement).click())
    expect(document.body.textContent).toContain('Це твоя головна ціль року. Після видалення потрібно буде обрати нову головну ціль')
    await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(button => button.textContent === 'ВСЕ ОДНО ВИДАЛИТИ')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(removeGoal).toHaveBeenCalledWith('b')
    await act(async () => root.render(createElement(GoalsTab, { goals: [goals[0]], compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ОБРАТИ ГОЛОВНУ ЦІЛЬ')!.click())
    await act(async () => (container.querySelector('input[type="radio"]') as HTMLInputElement).click())
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'ПІДТВЕРДИТИ ГОЛОВНУ ЦІЛЬ')!.click())
    expect(setMain).toHaveBeenCalledWith({ goalId: 'a' })
    await act(async () => root.unmount())
  })

  it('keeps long step text in a growing, wrapping field while editing', async () => {
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const action = 'Дуже довгий крок досягнення, який повинен повністю вміщуватися на вузькому екрані без горизонтального прокручування.'
    const goal = { id: 'long', title: 'Власна ціль', order: 0, isMain: false, sphere: 'custom', actions: [action], progress: 10, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals: [goal], compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'РЕДАГУВАТИ')!.click())
    const field = container.querySelector('textarea')!
    expect(field.value).toBe(action)
    expect(field.parentElement?.querySelector('[aria-hidden]')?.textContent).toBe(action + ' ')
    expect(field.className).toContain('overflow-hidden')
    expect(container.querySelector('form')?.textContent).not.toContain('ВИДАЛИТИ ЦІЛЬ')
    await act(async () => root.unmount())
  })

  it('moves a step using the pointer handle and preserves the resulting order', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    editGoal.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) })
    const { GoalsTab } = await import('@/features/vision/components/tabs/GoalsTab')
    const goal = { id: 'drag', title: 'Власна ціль', order: 0, isMain: false, sphere: 'custom', actions: ['Перший', 'Другий', 'Третій'], progress: 10, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalsTab, { goals: [goal], compact: true })))
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'РЕДАГУВАТИ')!.click())
    const handle = container.querySelector('[aria-label="Перетягнути крок 1"]') as HTMLButtonElement
    handle.setPointerCapture = vi.fn()
    const originalElementFromPoint = document.elementFromPoint
    document.elementFromPoint = () => container.querySelector('[data-goal-step="2"]')
    await act(async () => { handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); handle.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })) })
    document.elementFromPoint = originalElementFromPoint
    expect([...container.querySelectorAll('form textarea')].map(input => input.value)).toEqual(['Другий', 'Третій', 'Перший'])
    await act(async () => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(editGoal).toHaveBeenCalledWith(expect.objectContaining({ actions: ['Другий', 'Третій', 'Перший'] }))
    await act(async () => root.unmount())
  })

})
