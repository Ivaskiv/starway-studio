// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import { describe, expect, it, vi } from 'vitest'

const submit = vi.hoisted(() => vi.fn(() => ({ unwrap: async () => ({ id: 'saved-vision' }) })))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/features/vision/services/vision.api', () => ({ useCreateVisionMutation: () => [submit, { isLoading: false }] }))
vi.mock('react-hot-toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/wheel/hooks/useWheelFlowState', () => ({ resetWheelPersistedState: vi.fn() }))
vi.mock('@/ui', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Textarea: (props: any) => <textarea {...props} />,
  GlassCard: ({ children, ...props }: any) => <section {...props}>{children}</section>,
  GenerationCurtain: () => null,
  useGenerationCurtain: () => false,
  withMinimumDelay: (promise: Promise<unknown>) => promise,
}))

describe('WEB map questionnaire in Mini App', () => {
  it('sends the user’s three answers through the existing vision mutation', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { VisionQuestionnaire } = await import('@/features/vision/components/VisionQuestionnaire')
    const container = document.createElement('div'), root = createRoot(container), complete = vi.fn()
    await act(async () => root.render(createElement(VisionQuestionnaire, { embedded: true, onComplete: complete })))
    expect(container.textContent).not.toContain('Seed example')
    expect(container.textContent).not.toContain('Почати заново')
    const fields = [...container.querySelectorAll('textarea')]
    expect(fields).toHaveLength(3)
    await act(async () => fields.forEach((field, index) => { field.value = `Відповідь ${index + 1}`; Simulate.change(field) }))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent === 'Згенерувати систему')!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
    expect(submit).toHaveBeenCalledWith({ idealLife: 'Відповідь 1', noLongerNormal: 'Відповідь 2', pointB: 'Відповідь 3' })
    expect(complete).toHaveBeenCalledWith('saved-vision')
    await act(async () => root.unmount())
  })
})
