// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SessionSuccess } from '@/features/daily-cycle/components/session/SessionSuccess'
import { normalizeDailyAnalysis } from '@/features/daily-cycle/helpers/dailyCycleFlow.utils'

it('shows only supplied analysis once and leaves completion to the existing action', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const analysis = normalizeDailyAnalysis({ main_insight: 'Висновок.', what_worked: ['Крок', 'Крок.'], energy_drain_summary: 'Перешкода', drain_chips: ['Перешкода.'], tomorrow: ['План'] }, { win: 'Не підставляти.' })
  const container = document.createElement('div'); const root = createRoot(container); const finish = vi.fn()
  try {
    await act(async () => root.render(<SessionSuccess session="evening" embedded stage="analysis" analysis={analysis} onFinishDay={finish} />))
    for (const heading of ['ГОЛОВНИЙ ВИСНОВОК', 'ЩО СПРАЦЮВАЛО', 'ЩО ЗАВАЖАЛО', 'ФОКУС НА ЗАВТРА']) expect(container.textContent).toContain(heading)
    expect(container.textContent?.match(/Крок/g)).toHaveLength(1)
    expect(container.textContent?.match(/Перешкода/g)).toHaveLength(1)
    expect(container.textContent).not.toContain('Не підставляти')
    expect(container.textContent).not.toContain('Середній')
    expect(container.querySelectorAll('button')).toHaveLength(1)
    await act(async () => container.querySelector('button')!.click())
    expect(finish).toHaveBeenCalledOnce()
  } finally { await act(async () => root.unmount()) }
})

it('does not manufacture an analysis from saved answers', () => {
  expect(normalizeDailyAnalysis(null, { win: 'Перемога.' })).toBeNull()
  expect(normalizeDailyAnalysis('AI-аналіз тимчасово недоступний. Відповіді збережено без втрати даних.', { win: 'Перемога.' })).toBeNull()
  const partial = normalizeDailyAnalysis({ main_insight: 'Висновок' }, { win: 'Перемога.' })!
  expect(partial.what_worked).toEqual([])
  expect(partial.tomorrow).toEqual([])
  expect(partial.energy_drain_summary).toBe('')
  expect(partial.state_comparison).toBe('')
  expect(partial.goals_actions).toBe('')
  expect(partial.obstacle_analysis).toBe('')
  expect(partial.decision_chain).toBe('')
})

it.each(['analysis', 'saved'] as const)('shows persisted coach fields on the %s screen and omits missing fields', async stage => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const analysis = normalizeDailyAnalysis(JSON.stringify({ main_insight: 'Усвідомлення', state_comparison: 'Ранок і вечір', goals_actions: 'Виконана дія і ціль', obstacle_analysis: 'Факт і припущення', decision_chain: 'Наявні ланки' }), null)
  const container = document.createElement('div'); const root = createRoot(container)
  const summary = { date: '16 грудня', morningSaved: true, eveningSaved: true, tasksLabel: '1 з 2 виконано' }
  try {
    await act(async () => root.render(<SessionSuccess session="evening" embedded stage={stage} analysis={analysis} onFinishDay={() => {}} completionSummary={summary} />))
    for (const value of ['Ранок і вечір', 'Виконана дія і ціль', 'Факт і припущення', 'Наявні ланки']) expect(container.textContent).toContain(value)
    const old = normalizeDailyAnalysis(JSON.stringify({ main_insight: 'Старий висновок' }), null)
    await act(async () => root.render(<SessionSuccess session="evening" embedded stage={stage} analysis={old} onFinishDay={() => {}} completionSummary={summary} />))
    expect(container.textContent).toContain('Старий висновок')
    expect(container.textContent).not.toContain('СТАН УПРОДОВЖ ДНЯ')
    expect(container.textContent).not.toContain('ЦІЛІ ТА ДІЇ')
    expect(container.textContent).not.toContain('ПЕРЕШКОДИ ТА МОЖЛИВІ ЗАКОНОМІРНОСТІ')
    expect(container.textContent).not.toContain('ВІД СТАНУ ДО ДІЙ')
  } finally { await act(async () => root.unmount()) }
})

it('renders persisted completion details without duplicating text or running actions on mount', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const analysis = normalizeDailyAnalysis({ main_insight: 'Усвідомлення', tomorrow: ['Орієнтир', 'Усвідомлення'] }, null)
  const container = document.createElement('div'); const root = createRoot(container)
  const finish = vi.fn(), telegram = vi.fn()
  try {
    await act(async () => root.render(<SessionSuccess session="evening" embedded analysis={analysis} onFinishDay={finish} completionSummary={{ date: '16 грудня 2026', morningSaved: true, eveningSaved: true, tasksLabel: '1 з 2 виконано', tasksPending: true, win: 'Моя перемога', onReturnToTelegram: telegram }} />))
    for (const text of ['16 грудня 2026', 'Ранкова сесія', 'Вечірня сесія', '1 з 2 виконано', 'Моя перемога', 'Усвідомлення', 'Орієнтир', 'ПОВЕРНУТИСЯ В TELEGRAM']) expect(container.textContent).toContain(text)
    expect(container.textContent?.match(/Усвідомлення/g)).toHaveLength(1)
    const pending = [...container.querySelectorAll('span')].find(item => item.textContent === '1 з 2 виконано')!
    expect(pending.className).toContain('text-[var(--semantic-warning)]')
    expect(finish).not.toHaveBeenCalled(); expect(telegram).not.toHaveBeenCalled()
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent?.includes('TELEGRAM'))!.click())
    expect(telegram).toHaveBeenCalledOnce(); expect(finish).not.toHaveBeenCalled()
  } finally { await act(async () => root.unmount()) }
})

it('offers a separate analysis retry without invoking completion', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div'); const root = createRoot(container)
  const finish = vi.fn(), retry = vi.fn()
  try {
    await act(async () => root.render(<SessionSuccess session="evening" embedded analysis={null} onFinishDay={finish} completionSummary={{ date: '16 грудня', morningSaved: true, eveningSaved: true, tasksLabel: '0 з 2 виконано', onRetryAnalysis: retry }} />))
    const button = [...container.querySelectorAll('button')].find(item => item.textContent?.includes('СТВОРИТИ АНАЛІЗ ДНЯ'))!
    await act(async () => button.click())
    expect(retry).toHaveBeenCalledOnce()
    expect(finish).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('ГОЛОВНЕ УСВІДОМЛЕННЯ')
  } finally { await act(async () => root.unmount()) }
})
