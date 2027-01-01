// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('@/features/web-map/services/web-map.api', () => ({ useSendCoachQuestionMutation: () => [mock.send, { isLoading: false }] }))
import { CoachTab } from '@/features/vision/components/tabs/CoachTab'

describe('human coach question', () => {
  it('prevents empty and duplicate sends and only reports success after delivery', async () => {
    let resolve!: () => void
    mock.send.mockReturnValue({ unwrap: () => new Promise<void>(done => { resolve = done }) })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CoachTab />))
    const button = container.querySelector('button')!
    expect(button.disabled).toBe(true)
    const input = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Допоможи')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('input[name="privacyConsent"]')!.click()
    })
    expect(button.disabled).toBe(false)
    await act(async () => { button.click(); button.click() })
    expect(mock.send).toHaveBeenCalledTimes(1)
    expect(mock.send).toHaveBeenCalledWith({ message: 'Допоможи', aiConsent: false, privacyConsent: true })
    expect(container.textContent).not.toContain('надіслано коучу')
    await act(async () => resolve())
    expect(container.textContent).toContain('надіслано коучу')
    await act(async () => root.unmount())
  })
  it('sends explicit question consent and resets it after success', async () => {
    mock.send.mockReturnValue({ unwrap: () => Promise.resolve() })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CoachTab />))
    const checkbox = container.querySelector('input[name="aiConsent"]') as HTMLInputElement
    expect(checkbox.checked).toBe(false)
    expect(container.textContent).toContain('передати моє запитання до OpenAI для автоматизованої підготовки чернетки')
    expect(container.textContent).not.toContain('AI-чернетки')
    const input = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Питання')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('input[name="privacyConsent"]')!.click()
      checkbox.click()
    })
    await act(async () => container.querySelector('button')!.click())
    expect(mock.send).toHaveBeenLastCalledWith({ message: 'Питання', aiConsent: true, privacyConsent: true })
    expect(checkbox.checked).toBe(false)
    await act(async () => root.unmount())
  })
  it('reports delivery failure without claiming success', async () => {
    mock.send.mockReturnValue({ unwrap: () => Promise.reject(new Error('delivery')) })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CoachTab />))
    const input = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Питання')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('input[name="privacyConsent"]')!.click()
    })
    await act(async () => { container.querySelector('button')!.click() })
    expect(container.textContent).toContain('Не вдалося надіслати')
    expect(container.textContent).not.toContain('надіслано коучу')
    expect(input.value).toBe('Питання')
    await act(async () => root.unmount())
  })
  it('explains when the assigned coach is unavailable', async () => {
    mock.send.mockReturnValue({ unwrap: () => Promise.reject({ data: { error: 'coach_unavailable' } }) })
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(<CoachTab />))
    const input = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Питання')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      container.querySelector<HTMLInputElement>('input[name="privacyConsent"]')!.click()
    })
    await act(async () => { container.querySelector('button')!.click() })
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Звернись до підтримки')
    expect(input.value).toBe('Питання')
    await act(async () => root.unmount())
  })
})
