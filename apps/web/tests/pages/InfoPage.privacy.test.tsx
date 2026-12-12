// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/auth/components/AuthModal', () => ({ default: () => null }))
vi.mock('@/hooks/useSmartNavigation', () => ({ useSmartNavigation: () => ({ navigateTo: vi.fn(), authModalOpen: false, closeAuthModal: vi.fn() }) }))
vi.mock('@/ui', () => ({ GlassCard: ({ children }: { children: React.ReactNode }) => createElement('section', null, children) }))

describe('existing public privacy page', () => {
  it('shows a pending review notice without publishing the unapproved monthly AI draft', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const { default: InfoPage } = await import('@/pages/InfoPage')
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/privacy'] }, createElement(InfoPage))))
    expect(container.textContent).toContain('Інформацію про AI-планування місяця буде опубліковано після затвердження умов приватності.')
    expect(container.textContent).not.toContain('[повне ім’я')
    expect(container.textContent).not.toContain('Готовий текст для перевірки')
    await act(async () => root.unmount())
  })

  it('does not display the privacy notice on other info pages', async () => {
    const { default: InfoPage } = await import('@/pages/InfoPage')
    const container = document.createElement('div')
    const root = createRoot(container)
    await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/about'] }, createElement(InfoPage))))
    expect(container.textContent).not.toContain('Інформацію про AI-планування місяця')
    await act(async () => root.unmount())
  })
})
