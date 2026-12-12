// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SessionSuccess } from '@/features/daily-cycle/components/session/SessionSuccess'
import { ROUTES } from '@/config/routes'

it('opens the existing task route and closes the Telegram WebApp', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const close = vi.fn()
  vi.stubGlobal('Telegram', { WebApp: { close } })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    await act(async () => root.render(<SessionSuccess session="morning" embedded onFinishDay={vi.fn()} tasks={[{ id: 'task-1', userId: 'user-1', source: 'aiMentor', title: 'Перший крок' }]} />))
    const link = Array.from(container.querySelectorAll('a')).find(element => element.textContent?.includes('ПЕРЕЙТИ ДО ЗАВДАНЬ'))
    expect(link?.getAttribute('href')).toBe(ROUTES.MICROTASKS)
    const closeButton = Array.from(container.querySelectorAll('button')).find(element => element.textContent?.includes('ПОВЕРНУТИСЯ В TELEGRAM'))
    expect(closeButton).toBeDefined()
    await act(async () => closeButton?.click())
    expect(close).toHaveBeenCalledOnce()
  } finally {
    await act(async () => root.unmount())
    vi.unstubAllGlobals()
  }
})
