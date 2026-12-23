// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import CycleDayReportModal from '../../../src/features/daily-cycle/components/CycleDayReportModal'

it('renders the day report without attributing analysis to AI', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const container = document.createElement('div')
  const root = createRoot(container)
  const props = { dateKey: '2026-12-21', entry: null, morningAnswers: [], eveningAnswers: [], tasks: [], onClose: vi.fn() }
  try {
    await act(async () => root.render(<CycleDayReportModal {...props} />))
    expect(container.textContent).toContain('Аналіз дня')
    expect(container.textContent).toContain('аналіз ще не сформовано')
    expect(container.textContent).not.toMatch(/AI-аналіз|ШІ/)
    await act(async () => root.render(<CycleDayReportModal {...props} morningAnswers={[{ id: '1', question: 'state', answer: 'Добре' }]} />))
    expect(container.textContent).toContain('Аналіз з’явиться після повного завершення дня.')
    expect(container.textContent).not.toMatch(/AI-аналіз|ШІ/)
  } finally {
    await act(async () => root.unmount())
  }
})
