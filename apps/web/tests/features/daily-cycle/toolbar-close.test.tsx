import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DailyCycleToolbar } from '@/features/daily-cycle/components/DailyCycleToolbar'

describe('DailyCycleToolbar close ownership', () => {
  const props = {
    embedded: true,
    session: 'morning' as const,
    onSessionChange: vi.fn(),
    onOpenMicroTasks: vi.fn(),
    onBackToDashboard: vi.fn(),
    onOpenTelegram: vi.fn(),
    onClose: vi.fn(),
    isGeneratingTelegramResume: false,
    isSendingSessionHandoff: false,
    telegramBotActive: false,
    isTelegramLinkLoading: false,
  }

  it.each(['morning', 'evening'] as const)(
    'does not render a duplicate close button in an outer modal: %s',
    session => {
      const markup = renderToStaticMarkup(
        createElement(DailyCycleToolbar, {
          ...props,
          session,
          hideClose: true,
        }),
      )

      expect(markup).not.toContain('aria-label="Закрити сесію"')
      expect(markup).toContain('Ранок')
      expect(markup).toContain('Вечір')
    },
  )

  it('preserves the close button in the standalone embedded flow', () => {
    const markup = renderToStaticMarkup(
      createElement(DailyCycleToolbar, props),
    )

    expect(markup).toContain('aria-label="Закрити сесію"')
  })
})
