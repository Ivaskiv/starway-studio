// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { CommerceStatusLabel } from '@/features/zoom/components/calendar/CommerceStatusLabel'
import { UserDayRow, UserDaySummaryLink } from '@/features/zoom/components/calendar/UserDayRow'

async function mount(node: React.ReactNode) {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(<MemoryRouter>{node}</MemoryRouter>))
  return { container, unmount: () => act(async () => { root.unmount(); container.remove() }) }
}

describe('calendar day row', () => {
  it('keeps the status icon on the right, large and coloured, with no time zone text', async () => {
    const { container, unmount } = await mount(
      <UserDayRow
        time="09:00"
        title="Ранкова сесія"
        status={<CommerceStatusLabel label="ЗАПИТ ЗАКРИТО" size="lg" />}
        surfaceClassName="border-sky-400/30"
        to="/miniapp/daily-cycle?session=morning&date=2026-12-29"
      />,
    )
    const link = container.querySelector('a')!
    expect(link.firstElementChild?.textContent).toBe('Ранкова сесія')
    expect(link.lastElementChild?.querySelector('[role="button"]')?.getAttribute('class')).toContain('h-11 w-11')
    expect(link.querySelector('svg')?.getAttribute('class')).toContain('text-rose-300')
    expect(container.textContent).not.toContain('Europe/Kyiv')
    await unmount()
  })

  it('renders the day summary as a short row, not an uppercase text link', async () => {
    const { container, unmount } = await mount(<UserDaySummaryLink to="/miniapp/journal?date=2026-12-29" />)
    expect(container.textContent).toBe('Підсумок дня')
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/miniapp/journal?date=2026-12-29')
    await unmount()
  })
})
