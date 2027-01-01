import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { UserWeekSelector } from '@/features/zoom/components/calendar/UserWeekControls'
import { countLabel } from '@/features/zoom/components/calendar/userSessionPresentation'

it.each([['week', 'ТИЖДЕНЬ'], ['day', 'ДЕНЬ'], ['list', 'СПИСОК']] as const)('marks only the chosen mode as active: %s', (mode, label) => {
  const html = renderToStaticMarkup(
    <UserWeekSelector weekDays={[]} currentDate={new Date()} presentationMode={mode} onPresentationModeChange={() => {}} sessionsOnDay={() => []} onSelectDay={() => {}} />,
  )
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
  expect(html).toMatch(new RegExp(`aria-pressed="true"[^>]*>${label}`))
})

it('uses correct Ukrainian plural forms', () => {
  expect([1, 2, 5, 11, 21, 22].map(count => countLabel(count, 'подія', 'події', 'подій')))
    .toEqual(['1 подія', '2 події', '5 подій', '11 подій', '21 подія', '22 події'])
})
