// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ save: vi.fn(), clear: vi.fn(), complete: vi.fn(), goToStep: vi.fn(), prevStep: vi.fn() }))
vi.mock('@/app/hooks', () => ({ useAppSelector: (selector: any) => selector({ auth: { user: { id: 'owner' } } }) }))
vi.mock('@/features/app/useAppFlowStore', () => ({ useAppFlowStore: (selector: any) => selector({ completeWheel: state.complete }) }))
vi.mock('@/features/wheel/services/wheel.api', () => ({ useCreateWheelAssessmentMutation: () => [state.save, { isLoading: false }] }))
vi.mock('@/features/wheel/components/WheelChart', () => ({ default: () => null }))
vi.mock('@/features/wheel/components/SphereSlider', () => ({ SphereSlider: () => null }))
vi.mock('@/ui', () => ({ Button: ({ children, ...props }: any) => <button {...props}>{children}</button>, GenerationCurtain: () => null, useGenerationCurtain: () => false, withMinimumDelay: (promise: Promise<unknown>) => promise }))
vi.mock('@/features/wheel/hooks/useWheelFlowState', async () => {
  const { WHEEL_CATEGORIES } = await import('@/features/wheel/types/wheel.types')
  const spheres = WHEEL_CATEGORIES.map((category) => ({ categoryId: category.id, score: 5, note: 'saved draft' }))
  return { useWheelFlowState: () => ({ step: 8, spheres, activeSphere: spheres[7], activeSphereIndex: 7, isFirstStep: false, isLastStep: true, canProceed: true, nextStep: vi.fn(), prevStep: state.prevStep, setScore: vi.fn(), setNote: vi.fn(), goToStep: state.goToStep, restart: vi.fn(), clearDraft: state.clear }) }
})

describe('WheelForm submission', () => {
  beforeEach(() => { vi.clearAllMocks(); (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true })
  it('keeps step indicators and back action usable in the compact navigation', async () => {
    const { WheelForm } = await import('@/features/wheel/components/WheelForm')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(WheelForm, { responsive: true })))
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button[title]')]
    expect(buttons).toHaveLength(8)
    expect(buttons.every(button => button.className.includes('h-11'))).toBe(true)
    await act(async () => buttons[2].click())
    expect(state.goToStep).toHaveBeenCalledWith(3)
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Назад'))!.click())
    expect(state.prevStep).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
  })
  it('does not clear the draft or claim success for quota errors', async () => {
    state.save.mockReturnValue({ unwrap: () => Promise.reject({ data: { error: 'WHEEL_QUOTA_EXCEEDED' } }) })
    const { WheelForm } = await import('@/features/wheel/components/WheelForm')
    const unconfirmed = vi.fn(), completed = vi.fn()
    const container = document.createElement('div'), actualRoot = createRoot(container)
    await act(async () => actualRoot.render(createElement(WheelForm, { onUnconfirmed: unconfirmed, onComplete: completed })))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent?.includes('Завершити діагностику'))!
    await act(async () => button.click())
    expect(state.save).toHaveBeenCalledOnce()
    expect(state.save.mock.calls[0][0].scores).toHaveLength(8)
    expect(unconfirmed).toHaveBeenCalledOnce()
    expect(state.clear).not.toHaveBeenCalled()
    expect(completed).not.toHaveBeenCalled()
    await act(async () => actualRoot.unmount())
  })
  it('blocks rapid duplicate submissions while the request is in flight', async () => {
    let resolve!: (value: unknown) => void
    state.save.mockReturnValue({ unwrap: () => new Promise((done) => { resolve = done }) })
    const { WheelForm } = await import('@/features/wheel/components/WheelForm')
    const container = document.createElement('div'), root = createRoot(container)
    await act(async () => root.render(createElement(WheelForm)))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent?.includes('Завершити діагностику'))!
    await act(async () => { button.click(); button.click() })
    expect(state.save).toHaveBeenCalledOnce()
    await act(async () => resolve({ id: 'saved' }))
    expect(state.clear).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
  })
})
