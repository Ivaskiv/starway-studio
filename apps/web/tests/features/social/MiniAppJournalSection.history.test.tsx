// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ date: '', failed: false, range: null as null | { start: string; end: string } }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useGetDailyEntryByDateQuery: (date: string) => {
  data.date = date
  return { currentData: { content: { morning: { identity: `Ранок ${date}` }, evening: { win: 'Моя перемога' } }, aiAnalysis: { main_insight: 'Висновок дня' } } }
} }))
vi.mock('@/features/journal/journal.api', () => ({ useGetJournalRangeQuery: (range: { start: string; end: string }) => { data.range = range; return { currentData: { days: [{ dateKey: data.date, microTasks: { items: [{ id: 'task:t1:done', title: 'Виконано: Прогулянка' }] } }] } } } }))
vi.mock('@/features/microTask/services/microTask.api', () => ({ useGetMicroTaskResponsesQuery: () => ({ data: [{ microTaskId: 't1', reflection: 'Мій запис' }, { microTaskId: 't2', reflection: 'Інший запис' }], isError: data.failed }) }))
import MiniAppJournalSection from '@/features/social/components/MiniAppJournalSection'

let dispose: (() => Promise<void>) | undefined
afterEach(async () => { await dispose?.(); dispose = undefined; vi.unstubAllGlobals() })
describe('journal history', () => {
  it('shows selected day answers, matching task result and summary', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container)
    dispose = async () => { await act(async () => root.unmount()); container.remove() }
    await act(async () => root.render(<MemoryRouter initialEntries={['/miniapp/journal?date=2026-11-25']}><MiniAppJournalSection /></MemoryRouter>))
    const input = container.querySelector('input[type=date]') as HTMLInputElement
    expect(input.value).toBe('2026-11-25')
    expect(container.textContent).toContain(`Ранок ${input.value}`)
    expect(container.textContent).toContain('Моя перемога')
    expect(container.textContent).toContain('Виконано: Прогулянка')
    expect(container.textContent).toContain('Мій запис')
    expect(container.textContent).not.toContain('Інший запис')
    expect(container.textContent).toContain('Висновок дня')
    const morning = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('РАНКОВІ ВІДПОВІДІ'))!
    const panel = document.getElementById(morning.getAttribute('aria-controls')!) as HTMLElement
    expect(morning.getAttribute('aria-expanded')).toBe('false')
    expect(panel.hidden).toBe(true)
    await act(async () => morning.click())
    expect(morning.getAttribute('aria-expanded')).toBe('true')
    expect(panel.hidden).toBe(false)
    await act(async () => morning.click())
    expect(panel.hidden).toBe(true)
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2026-11-25'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(data.date).toBe('2026-11-25')
    expect(container.textContent).toContain('Ранок 2026-11-25')
    const previous = container.querySelector('button[aria-label="Попередній день"]') as HTMLButtonElement
    const next = container.querySelector('button[aria-label="Наступний день"]') as HTMLButtonElement
    await act(async () => previous.click())
    expect(data.date).toBe('2026-11-24')
    expect(new Date(data.range!.start).getDate()).toBe(24)
    expect(container.textContent).toContain('Ранок 2026-11-24')
    await act(async () => next.click())
    expect(data.date).toBe('2026-11-25')
    const picker = vi.fn()
    Object.defineProperty(input, 'showPicker', { value: picker, configurable: true })
    await act(async () => input.click())
    expect(picker).toHaveBeenCalledOnce()
    const today = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'СЬОГОДНІ')!
    const now = new Date()
    const todayKey = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
    await act(async () => today.click())
    expect(data.date).toBe(todayKey)
  })
})
