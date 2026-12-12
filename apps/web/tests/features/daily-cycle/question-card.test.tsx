// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import QuestionCard from '@/features/daily-cycle/components/session/QuestionCard'
import SessionHeader from '@/features/daily-cycle/components/session/SessionHeader'
import { DailyCycleToolbar } from '@/features/daily-cycle/components/DailyCycleToolbar'

const question = { id: 'identity', label: 'Питання', type: 'text' as const }

describe('daily cycle question presentation', () => {
  it('renders a three-line textarea, grows for multiline content and does not submit on Enter', async () => {
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const submit = vi.fn(); const blur = vi.fn()
    const height = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(180)
    function Form() { const [value, setValue] = useState('відновлений\nтекст'); return <QuestionCard question={question} value={value} onChange={setValue} onBlur={blur} onSubmit={submit} /> }
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<Form />))
    const textarea = container.querySelector('textarea')!
    expect(textarea.rows).toBe(3)
    expect(textarea.value).toBe('відновлений\nтекст')
    expect(textarea.style.height).toBe('180px')
    height.mockReturnValue(240)
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, 'перший рядок\nдругий рядок\nтретій рядок')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(textarea.value).toContain('\n')
    expect(textarea.style.height).toBe('240px')
    expect(submit).not.toHaveBeenCalled()
    await act(async () => textarea.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(blur).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    height.mockRestore()
  })
  it('keeps one session icon in the header and no decorative toolbar emojis', () => {
    const header = renderToStaticMarkup(<SessionHeader session="evening" dayNumber={1} current={1} total={5} progress={0} />)
    const toolbar = renderToStaticMarkup(<DailyCycleToolbar embedded session="evening" onSessionChange={vi.fn()} onBackToDashboard={vi.fn()} onOpenTelegram={vi.fn()} isGeneratingTelegramResume={false} isSendingSessionHandoff={false} telegramBotActive={false} isTelegramLinkLoading={false} />)
    expect((header.match(/<svg/g) ?? [])).toHaveLength(1)
    expect(header + toolbar).not.toMatch(/[🌅🌞🌙]/u)
    expect(toolbar).toContain('Закрити сесію')
  })
})
