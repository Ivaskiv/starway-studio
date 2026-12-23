// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const confirmMonthPlan = vi.hoisted(() => vi.fn())
const generateMonthPlanAiDraft = vi.hoisted(() => vi.fn())
vi.mock('@/features/web-map/services/web-map.api', async () => {
  const actual = await vi.importActual<typeof import('@/features/web-map/services/web-map.api')>('@/features/web-map/services/web-map.api')
  return {
    ...actual,
    useConfirmMonthPlanMutation: () => [confirmMonthPlan, { isLoading: false, isError: false }],
    useGenerateMonthPlanAiDraftMutation: () => [generateMonthPlanAiDraft, { isLoading: false }],
  }
})

const januaryPlan = {
  id: 'january',
  month: 1,
  year: 2026,
  focus: 'Стабілізувати сферу «Духовність»',
  actions: ['Визначити ритм', 'Перевірити результат'],
  goalIds: ['goal-1'],
  status: 'active' as const,
  doneActions: [],
  missedActions: [],
  aiAnalysis: 'Зібрати системний ритм цього місяця.',
}

describe('compact months tab', () => {
  it('uses the selected month, supports year rollover, and opens only canonical destinations', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const selectMonth = vi.fn()
    const openDailyCycle = vi.fn()
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MonthsTab, {
      months: [januaryPlan],
      selectedMonth: { month: 1, year: 2026 },
      selectMonth,
      compact: true,
      onOpenDailyCycle: openDailyCycle,
    })))

    expect(container.textContent).toContain('січень 2026')
    expect(container.textContent).toContain('Стабілізувати сферу «Духовність»')
    expect(container.textContent).not.toContain('НЕДОСТУПНО')
    expect(container.textContent).not.toContain('ШЛЯХ ЗМІН')
    const articles = [...container.querySelectorAll('article')]
    expect(articles[0].textContent).toContain('МІСЯЧНИЙ ФОКУС')
    expect(container.textContent).toContain('Ключові дії та пріоритети')
    expect(container.textContent).toContain('Зібрати системний ритм цього місяця.')
    expect(container.textContent).not.toContain('ШЛЯХ РОЗВИТКУ')
    expect(container.textContent).not.toContain('ЩОДЕННІ ДІЇ')
    expect(container.textContent).not.toContain('ВІДКРИТИ ПЛАН МІСЯЦЯ')
    expect(container.textContent).not.toContain('МІСЯЦІ РОКУ')

    await act(async () => (container.querySelector('[aria-label="Попередній місяць"]') as HTMLButtonElement).click())
    expect(selectMonth).toHaveBeenCalledWith(12, 2025)
    await act(async () => (container.querySelector('[aria-label="Наступний місяць"]') as HTMLButtonElement).click())
    expect(selectMonth).toHaveBeenCalledWith(2, 2026)

    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Відкрити план місяця"]')!.click())
    expect(document.body.textContent).toContain('1. Визначити ритм')

    expect(openDailyCycle).not.toHaveBeenCalled()
    await act(async () => root.unmount())
  })

  it('shows an archived goal in historical plans but excludes it from new plan choices', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div'), root = createRoot(container)
    const active = { id: 'active', order: 0, isMain: false, sphere: 'health', title: 'Нова ціль', actions: [], progress: 5, status: 'active' as const }
    await act(async () => root.render(createElement(MonthsTab, { months: [januaryPlan], selectedMonth: { month: 1, year: 2026 }, compact: true, goals: [active], historicalGoals: [{ id: 'goal-1', title: 'Збережена ціль', sphere: 'mind' }] })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Відкрити план місяця"]')!.click())
    expect(document.body.textContent).toContain('Збережена ціль')
    await act(async () => [...document.querySelectorAll('button')].find(button => button.textContent === 'ЗМІНИТИ ПЛАН')!.click())
    const select = document.querySelector('select')!
    expect([...select.options].map(option => option.value)).toEqual(['', 'active'])
    expect(select.value).toBe('')
    await act(async () => root.unmount())
  })

  it('does not invent a monthly focus or actions for an unsaved month', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MonthsTab, {
      months: [januaryPlan],
      selectedMonth: { month: 2, year: 2026 },
      compact: true,
    })))

    expect(container.textContent).toContain('Місячний фокус ще не сформований.')
    expect(container.querySelector('article')?.textContent).not.toContain('Стабілізувати сферу «Духовність»')
    expect(container.querySelector('[aria-label="Сформувати план"]')).not.toBeNull()
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    expect(document.body.textContent).toContain('ПЛАН МІСЯЦЯ')
    expect(document.body.textContent).toContain('Сформуйте план вручну')
    expect(container.querySelectorAll('input')).toHaveLength(0)
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.body.textContent).not.toContain('Сформуйте план вручну')
    await act(async () => root.unmount())
  })

  it('keeps an unsaved manual plan open and preserves input across equivalent goals rerenders', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = { id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const }

    await act(async () => root.render(createElement(MonthsTab, {
      months: [], goals: [goal], selectedMonth: { month: 2, year: 2026 }, compact: true,
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    const focusInput = document.body.querySelector('input') as HTMLInputElement
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
    await act(async () => {
      descriptor?.set?.call(focusInput, 'Зберегти введений фокус')
      focusInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    await act(async () => root.render(createElement(MonthsTab, {
      months: [], goals: [{ ...goal, actions: [...goal.actions] }], selectedMonth: { month: 2, year: 2026 }, compact: true,
    })))

    expect(document.body.textContent).toContain('ПЛАН МІСЯЦЯ')
    expect((document.body.querySelector('input') as HTMLInputElement).value).toBe('Зберегти введений фокус')
    await act(async () => root.unmount())
  })

  it('keeps the selected plan modal open across equivalent plan array rerenders', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MonthsTab, {
      months: [januaryPlan], selectedMonth: { month: 1, year: 2026 }, compact: true,
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Відкрити план місяця"]')!.click())
    await act(async () => root.render(createElement(MonthsTab, {
      months: [{ ...januaryPlan, actions: [...januaryPlan.actions], goalIds: [...januaryPlan.goalIds] }], selectedMonth: { month: 1, year: 2026 }, compact: true,
    })))

    expect(document.body.textContent).toContain('ПЛАН МІСЯЦЯ')
    expect(document.body.textContent).toContain('Визначити ритм')
    await act(async () => root.unmount())
  })

  it('closes the planning modal when the selected period changes', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)

    await act(async () => root.render(createElement(MonthsTab, {
      months: [], selectedMonth: { month: 2, year: 2026 }, compact: true,
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    await act(async () => root.render(createElement(MonthsTab, {
      months: [], selectedMonth: { month: 3, year: 2026 }, compact: true,
    })))

    expect(document.body.textContent).not.toContain('ПЛАН МІСЯЦЯ')
    await act(async () => root.unmount())
  })

  it('allows a fresh consented retry after an authorization block and shows the editable draft', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    confirmMonthPlan.mockClear()
    generateMonthPlanAiDraft.mockReset()
    generateMonthPlanAiDraft.mockReturnValueOnce({ unwrap: () => Promise.reject({ status: 423, data: { error: 'MONTH_PLAN_AI_AUTHORIZATION_PENDING' } }) })
      .mockReturnValueOnce({ unwrap: () => Promise.resolve({ goalId: 'goal-1', focus: 'Новий фокус', actions: ['Перша дія', 'Друга дія'] }) })
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = { id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const }

    await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/miniapp/tracker'] }, createElement(MonthsTab, {
      months: [], goals: [goal], selectedMonth: { month: 2, year: 2026 }, compact: true,
    }))))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    expect(document.body.textContent).toContain('СТВОРИТИ ВРУЧНУ')
    expect(document.body.textContent).toContain('СФОРМУВАТИ З AI')
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'СФОРМУВАТИ З AI')!.click())
    expect(document.body.textContent).toContain('Для AI-планування до OpenAI призначені лише:')
    expect(document.body.textContent).toContain('Я погоджуюсь на передачу описаного контексту до OpenAI для створення цієї чернетки.')
    expect(document.body.textContent).not.toContain('Після погодження умов приватності AI-чернетка буде доступна для перевірки й редагування.')
    expect(document.body.querySelector('a[href="/privacy"]')).toBeNull()
    expect(document.body.textContent).not.toContain('ПОЛІТИКА ПРИВАТНОСТІ')
    expect((document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false)
    expect(([...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => (document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ')!.click())

    expect(generateMonthPlanAiDraft).toHaveBeenCalledWith({ year: 2026, month: 2, goalId: 'goal-1', consent: true })
    expect(document.body.textContent).toContain('MONTH_PLAN_AI_AUTHORIZATION_PENDING')
    const retryButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ') as HTMLButtonElement
    expect(retryButton.disabled).toBe(true)
    await act(async () => retryButton.click())
    expect(generateMonthPlanAiDraft).toHaveBeenCalledTimes(1)
    await act(async () => (document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    expect(retryButton.disabled).toBe(false)
    await act(async () => retryButton.click())
    expect(generateMonthPlanAiDraft).toHaveBeenCalledTimes(2)
    expect(generateMonthPlanAiDraft).toHaveBeenLastCalledWith({ year: 2026, month: 2, goalId: 'goal-1', consent: true })
    expect(document.body.textContent).not.toContain('Формування з AI тимчасово недоступне')
    expect([...document.body.querySelectorAll('input')].map((input) => input.value)).toEqual(['Новий фокус', 'Перша дія', 'Друга дія', ''])
    const focusInput = document.body.querySelector('input') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(focusInput, 'Відредагований фокус')
      focusInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(focusInput.value).toBe('Відредагований фокус')
    expect(document.body.querySelector('a[href="/privacy"]')).toBeNull()
    expect(confirmMonthPlan).not.toHaveBeenCalled()
    expect((document.body.querySelector('select') as HTMLSelectElement).value).toBe('goal-1')
    expect(document.body.textContent).toContain('лютий 2026')
    await act(async () => root.unmount())
  })

  it.each([
    { status: 500, data: { error: 'server_error' } },
    { status: 423, data: { error: 'TEMPORARY_LOCK' } },
  ])('keeps AI draft generation retryable after a non-authorization failure: $status', async (failure) => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    generateMonthPlanAiDraft.mockReset()
    generateMonthPlanAiDraft
      .mockReturnValueOnce({ unwrap: () => Promise.reject(failure) })
      .mockReturnValueOnce({ unwrap: () => Promise.resolve({ goalId: 'goal-1', focus: 'Провести місячний огляд', actions: ['Провести 4 розмови', 'Оновити підсумок'] }) })
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = { id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const }

    await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/miniapp/tracker'] }, createElement(MonthsTab, {
      months: [], goals: [goal], selectedMonth: { month: 2, year: 2026 }, compact: true,
    }))))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'СФОРМУВАТИ З AI')!.click())
    await act(async () => (document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ')!.click())

    expect(document.body.textContent).toContain(failure.data.error)
    const retryButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ') as HTMLButtonElement
    expect(retryButton.disabled).toBe(true)
    expect((document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(false)
    await act(async () => (document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    expect(retryButton.disabled).toBe(false)
    await act(async () => retryButton.click())

    expect(generateMonthPlanAiDraft).toHaveBeenCalledTimes(2)
    expect((document.body.querySelector('input') as HTMLInputElement).value).toBe('Провести місячний огляд')
    await act(async () => root.unmount())
  })

  it('places a successful AI draft into the editable canonical confirmation form', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    confirmMonthPlan.mockClear()
    generateMonthPlanAiDraft.mockReturnValue({ unwrap: () => Promise.resolve({ goalId: 'goal-1', focus: 'Зосередити тиждень на продажах', actions: ['Провести 10 розмов', 'Зафіксувати підсумок щоп’ятниці'] }) })
    confirmMonthPlan.mockReturnValue({ unwrap: () => Promise.resolve(januaryPlan) })
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = { id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const }

    await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/miniapp/tracker'] }, createElement(MonthsTab, { months: [], goals: [goal], selectedMonth: { month: 2, year: 2026 }, compact: true }))))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'СФОРМУВАТИ З AI')!.click())
    await act(async () => (document.body.querySelector('input[type="checkbox"]') as HTMLInputElement).click())
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗГЕНЕРУВАТИ ЧЕРНЕТКУ')!.click())

    const inputs = [...document.body.querySelectorAll('input')] as HTMLInputElement[]
    expect(inputs.map((input) => input.value)).toEqual(['Зосередити тиждень на продажах', 'Провести 10 розмов', 'Зафіксувати підсумок щоп’ятниці', ''])
    expect(confirmMonthPlan).not.toHaveBeenCalled()
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗБЕРЕГТИ ПЛАН')!.click())
    expect(confirmMonthPlan).toHaveBeenCalledWith({
      year: 2026, month: 2, goalId: 'goal-1', focus: 'Зосередити тиждень на продажах', actions: ['Провести 10 розмов', 'Зафіксувати підсумок щоп’ятниці'],
    })
    await act(async () => root.unmount())
  })

  it('confirms the selected month using the authoritative annual goal and two actions', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    confirmMonthPlan.mockReturnValue({ unwrap: () => Promise.resolve(januaryPlan) })
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = {
      id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const,
    }

    await act(async () => root.render(createElement(MonthsTab, {
      months: [], goals: [goal], selectedMonth: { month: 2, year: 2026 }, compact: true,
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    expect(document.body.textContent).toContain('Стабілізувати сферу «Духовність»')
    expect(document.body.textContent).not.toContain('Стабілізувати сферу mind')
    const inputs = [...document.body.querySelectorAll('input')] as HTMLInputElement[]
    const setInput = (input: HTMLInputElement, value: string) => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
      descriptor?.set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await act(async () => {
      setInput(inputs[0], 'Стабілізувати ритм')
      setInput(inputs[1], 'Запланувати тиждень')
      setInput(inputs[2], 'Перевірити результат')
    })
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗБЕРЕГТИ ПЛАН')!.click())
    expect(confirmMonthPlan).toHaveBeenCalledWith({
      year: 2026, month: 2, goalId: 'goal-1', focus: 'Стабілізувати ритм', actions: ['Запланувати тиждень', 'Перевірити результат'],
    })
    await act(async () => root.unmount())
  })

  it('keeps form values open for retry when the canonical save fails', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    confirmMonthPlan.mockReturnValue({ unwrap: () => Promise.reject(new Error('network')) })
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div')
    const root = createRoot(container)
    const goal = { id: 'goal-1', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', actions: [], progress: 0, status: 'active' as const }
    await act(async () => root.render(createElement(MonthsTab, { months: [], goals: [goal], selectedMonth: { month: 3, year: 2026 }, compact: true })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Сформувати план"]')!.click())
    const inputs = [...document.body.querySelectorAll('input')] as HTMLInputElement[]
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
    await act(async () => {
      descriptor?.set?.call(inputs[0], 'Зберегти введений фокус')
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }))
      descriptor?.set?.call(inputs[1], 'Перша дія')
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }))
      descriptor?.set?.call(inputs[2], 'Друга дія')
      inputs[2].dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => [...document.body.querySelectorAll('button')].find((button) => button.textContent === 'ЗБЕРЕГТИ ПЛАН')!.click())
    expect((document.body.querySelectorAll('input')[0] as HTMLInputElement).value).toBe('Зберегти введений фокус')
    expect(document.body.textContent).toContain('ПЛАН МІСЯЦЯ')
    await act(async () => root.unmount())
  })

  it.each(['planned', 'active', 'done'] as const)('opens the single month-plan card for %s plans', async status => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
    const container = document.createElement('div'), root = createRoot(container)
    try {
      await act(async () => root.render(createElement(MonthsTab, { months: [{ ...januaryPlan, status }], selectedMonth: { month: 1, year: 2026 }, compact: true })))
      const cards = container.querySelectorAll<HTMLButtonElement>('[aria-label="Відкрити план місяця"]')
      expect(cards).toHaveLength(1)
      await act(async () => cards[0].click())
      expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
      expect(document.body.textContent).toContain(status === 'planned' ? 'Сформуйте план вручну' : 'Визначити ритм')
    } finally { await act(async () => root.unmount()) }
  })
})

it('closes the month plan with X and returns focus to its card', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const { MonthsTab } = await import('@/features/vision/components/tabs/MonthsTab')
  const container = document.createElement('div'); document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(createElement(MonthsTab, { months: [januaryPlan], selectedMonth: { month: 1, year: 2026 }, compact: true })))
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Відкрити план місяця"]')!
    await act(async () => trigger.click())
    const close = document.body.querySelector<HTMLButtonElement>('[aria-label="Закрити план місяця"]')!
    expect(close.closest('[role="dialog"]')).not.toBeNull()
    await act(async () => close.click())
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  } finally { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals() }
})
