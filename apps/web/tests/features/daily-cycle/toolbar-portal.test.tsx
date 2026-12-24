// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { DailyCycleToolbar } from '@/features/daily-cycle/components/DailyCycleToolbar'

describe('Daily cycle modal header', () => {
  it('renders all three tabs beside the single outer close button', async () => {
    const header = document.createElement('header')
    const slot = document.createElement('div')
    const close = document.createElement('button')
    close.setAttribute('aria-label', 'Закрити')
    header.append(slot, close)

    const host = document.createElement('div')
    document.body.append(header, host)
    const root = createRoot(host)

    const changeSession = vi.fn()
    const openTasks = vi.fn()
    const closeSession = vi.fn()

    try {
      await act(async () => {
        root.render(
          <DailyCycleToolbar
            embedded
            hideClose
            portalTarget={slot}
            session="morning"
            onSessionChange={changeSession}
            onOpenMicroTasks={openTasks}
            onClose={closeSession}
            onBackToDashboard={vi.fn()}
            onOpenTelegram={vi.fn()}
            isGeneratingTelegramResume={false}
            isSendingSessionHandoff={false}
            telegramBotActive={false}
            isTelegramLinkLoading={false}
          />
        )
      })

      const buttons = [...header.querySelectorAll('button')]
      expect(buttons).toHaveLength(4)
      expect(buttons.slice(0, 3).map(button => button.textContent?.trim()))
        .toEqual(['Ранок', 'День', 'Вечір'])
      expect(buttons[3]).toBe(close)
      expect(host.querySelectorAll('button')).toHaveLength(0)
      expect(header.querySelector('[aria-label="Закрити сесію"]')).toBeNull()

      await act(async () => buttons[1].click())
      expect(openTasks).toHaveBeenCalledTimes(1)

      await act(async () => buttons[2].click())
      expect(changeSession).toHaveBeenCalledWith('evening')
    } finally {
      await act(async () => root.unmount())
      header.remove()
      host.remove()
    }
  })
})
