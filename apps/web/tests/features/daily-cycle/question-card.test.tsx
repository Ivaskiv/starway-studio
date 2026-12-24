// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import QuestionCard from '@/features/daily-cycle/components/session/QuestionCard'
import SessionHeader from '@/features/daily-cycle/components/session/SessionHeader'
import { DailyCycleToolbar } from '@/features/daily-cycle/components/DailyCycleToolbar'
import SessionView from '@/features/daily-cycle/components/session/SessionView'
import { MemoryRouter } from 'react-router-dom'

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
  it('renders one progress indicator, one question surface and a clear local action bar', () => {
    const html = renderToStaticMarkup(<MemoryRouter><SessionView session="morning" dayNumber={1} current={2} total={5} progress={20} question={question} answer="Відповідь" isLast={false} isSubmitting={false} embedded onAnswerChange={vi.fn()} onNext={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)
    expect((html.match(/role="progressbar"/g) ?? [])).toHaveLength(1)
    expect(html).not.toContain('Питання 2 з 5')
    expect(html).toContain('КРОК 2 З 5')
    expect(html.indexOf('</textarea>')).toBeGreaterThan(-1)
    expect(html.indexOf('КРОК 2 З 5')).toBeGreaterThan(html.indexOf('</textarea>'))
    expect(html.indexOf('role="progressbar"')).toBeGreaterThan(html.indexOf('</textarea>'))

    expect((html.match(/glass-card/g) ?? [])).toHaveLength(1)
    expect(html).toContain('ДАЛІ')
    expect(html).toContain('min-h-11')
    expect(html).toContain('НАЗАД')
    const last = renderToStaticMarkup(<MemoryRouter><SessionView session="evening" dayNumber={1} current={5} total={5} progress={80} question={question} answer="Відповідь" isLast isSubmitting={false} embedded onAnswerChange={vi.fn()} onNext={vi.fn()} onBack={vi.fn()} /></MemoryRouter>)
    expect(last).toContain('ЗБЕРЕГТИ')
  })
  it('keeps one session icon in the header and no decorative toolbar emojis', () => {
    const header = renderToStaticMarkup(<SessionHeader session="evening" dayNumber={1} current={1} total={5} progress={0} />)
    const toolbar = renderToStaticMarkup(<DailyCycleToolbar embedded session="evening" onSessionChange={vi.fn()} onBackToDashboard={vi.fn()} onOpenTelegram={vi.fn()} isGeneratingTelegramResume={false} isSendingSessionHandoff={false} telegramBotActive={false} isTelegramLinkLoading={false} />)
    expect((header.match(/<svg/g) ?? [])).toHaveLength(1)
    expect(header + toolbar).not.toMatch(/[🌅🌞🌙]/u)
    expect(toolbar).toContain('Закрити сесію')
  })
})
