// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ update: vi.fn(), edit: vi.fn(), remove: vi.fn(), mapStatus: 'active', mutation: { isLoading: false, isError: false, isSuccess: false } }))
vi.mock('@/features/web-map/services/web-map.api', () => ({ useUpdateGoalProgressMutation: () => [state.update, state.mutation], useGetWebMapQuery: () => ({ data: { status: state.mapStatus } }), useEditWebMapGoalMutation: () => [state.edit, {}], useDeleteWebMapGoalMutation: () => [state.remove, {}] }))
vi.mock('@/ui', () => ({ Button: ({ children, loading: _loading, loadingText: _loadingText, ...props }: any) => <button {...props}>{children}</button>, Slider: ({ label, value, min, max, onValueChange }: any) => <><span>{label}</span><span>{min}-{max}</span><button type="button" onClick={() => onValueChange(40)}>SET 40</button><span>{value}</span></> }))

describe('WEB map goal card', () => {
  beforeEach(() => {
    state.mapStatus = 'active'
    state.edit.mockReset().mockReturnValue({ unwrap: vi.fn().mockResolvedValue({}) })
    state.remove.mockReset().mockReturnValue({ unwrap: vi.fn().mockResolvedValue({}) })
    state.update.mockReset()
    state.update.mockReturnValue({ unwrap: vi.fn().mockResolvedValue({ progress: 40 }) })
    Object.assign(state.mutation, { isLoading: false, isError: false, isSuccess: false })
  })
  it('expands with a keyboard-accessible button and preserves the save action', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalCard } = await import('@/features/vision/components/GoalCard')
    const goal = { id: 'saved', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', description: 'Повний текст мети', actions: [], progress: 35, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container), toggle = vi.fn()
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: false, onToggle: toggle, compact: true, position: 1 })))
    const button = container.querySelector('button')!
    expect(button.textContent).toContain('Духовність')
    expect(button.textContent).toContain('1')
    expect(container.querySelector('[aria-label="Ціль 1"]')).not.toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    await act(async () => button.click())
    expect(toggle).toHaveBeenCalledOnce()
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: true, onToggle: toggle, compact: true, position: 1 })))
    expect(container.textContent).toContain('Повний текст мети')
    expect(container.textContent).toContain('Прогрес цілі, %')
    expect(container.textContent).toContain('0-100')
    const save = [...container.querySelectorAll('button')].find(item => item.textContent === 'ЗБЕРЕГТИ')!
    expect(save.disabled).toBe(true)
    await act(async () => [...container.querySelectorAll('button')].find(item => item.textContent === 'SET 40')!.click())
    expect(save.disabled).toBe(false)
    await act(async () => save.click())
    expect(state.update).toHaveBeenCalledWith({ id: 'saved', progress: 40, status: 'active' })
    await act(async () => root.unmount())
  })

  it.each([0, 24, 55, 100])('renders the full-width API progress for %i%%', async progress => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalCard } = await import('@/features/vision/components/GoalCard')
    const goal = { id: 'g1', order: 0, isMain: progress === 55, sphere: 'custom', title: 'Ціль', actions: [], progress, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: false, onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), compact: true })))
    const bar = container.querySelector('progress')!
    expect(bar.value).toBe(progress)
    expect(bar.parentElement).toBe(container.firstElementChild)
    expect(bar.className).toContain('!h-[5px]')
    expect(bar.className).toContain(progress === 55 ? '[&::-webkit-progress-value]:!bg-amber-400' : '[&::-webkit-progress-value]:!bg-blue-600')
    await act(async () => root.unmount())
  })

  it('shows the recoverable API failure state', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    Object.assign(state.mutation, { isError: true })
    const { GoalCard } = await import('@/features/vision/components/GoalCard')
    const goal = { id: 'saved', order: 0, isMain: true, sphere: 'mind', title: 'Стабілізувати сферу mind', description: 'Повний текст мети', actions: [], progress: 35, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: true, onToggle: vi.fn(), compact: true, position: 1 })))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Не вдалося зберегти прогрес')
    await act(async () => root.unmount())
  })
  it('opens the shared editor only for an active map', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { GoalCard } = await import('@/features/vision/components/GoalCard')
    const goal = { id: 'g1', order: 0, isMain: true, sphere: 'custom', title: 'Початкова ціль', actions: [], progress: 35, status: 'active' as const }
    const container = document.createElement('div'), root = createRoot(container), onEdit = vi.fn()
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: false, onToggle: vi.fn(), onEdit })))
    await act(async () => (container.querySelector('[aria-label^="Редагувати"]') as HTMLButtonElement).click())
    expect(onEdit).toHaveBeenCalledOnce()
    expect(container.querySelector('[aria-label^="Видалити"]')).toBeNull()
    state.mapStatus = 'completed'
    await act(async () => root.render(createElement(GoalCard, { goal, expanded: false, onToggle: vi.fn(), onEdit })))
    expect(container.querySelector('[aria-label^="Редагувати"]')).toBeNull()
    await act(async () => root.unmount())
  })

})
