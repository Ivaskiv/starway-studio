// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const data = vi.hoisted(() => ({ content: {} as unknown }))
vi.mock('@/features/daily-cycle/services/daily.api', () => ({ useGetDailyEntryByDateQuery: () => ({ currentData: { content: data.content, aiAnalysis: null } }) }))
vi.mock('@/features/journal/journal.api', () => ({ useGetJournalRangeQuery: () => ({ currentData: { days: [] } }) }))
vi.mock('@/features/microTask/services/microTask.api', () => ({ useGetMicroTaskResponsesQuery: () => ({ data: [] }) }))
import MiniAppJournalSection from '@/features/social/components/MiniAppJournalSection'
import { toDateKey } from '@/features/journal/utils'

async function links(date: string, content: unknown) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  data.content = content
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => root.render(<MemoryRouter initialEntries={[`/miniapp/journal?date=${date}`]}><MiniAppJournalSection /></MemoryRouter>))
  const found = [...container.querySelectorAll('a')].map(link => [link.textContent, link.getAttribute('href')])
  await act(async () => root.unmount())
  return found
}

describe('answering from the journal', () => {
  const today = toDateKey(new Date())

  it('opens the question in one tap while the day is not answered', async () => {
    expect(await links(today, {})).toEqual([
      ['РАНКОВІ ВІДПОВІДІВІДПОВІСТИ', `/miniapp/daily-cycle?session=morning&date=${today}`],
      ['ВЕЧІРНІ ВІДПОВІДІВІДПОВІСТИ', `/miniapp/daily-cycle?session=evening&date=${today}`],
    ])
  })

  it('offers to continue a started session and leaves a finished one alone', async () => {
    const content = { morning: { focus: 'a' }, morningMeta: { completedAt: '2027-01-01T08:00:00Z' }, evening: { energy_in: 'b' } }
    expect(await links(today, content)).toEqual([['ПРОДОВЖИТИ', `/miniapp/daily-cycle?session=evening&date=${today}`]])
  })

  it('keeps older days as history only', async () => {
    expect(await links('2026-11-25', {})).toEqual([])
  })
})
