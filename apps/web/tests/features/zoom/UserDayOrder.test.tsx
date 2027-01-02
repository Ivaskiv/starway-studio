import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { UserWeekView } from '@/features/zoom/components/calendar/UserWeekView'
import { UserDailySessionRows } from '@/features/zoom/components/calendar/UserDayEvents'

const key = '2027-01-02'
const dailyCycle = { history: [{ date: `${key}T12:00:00.000Z`, content: { morning: { focus: 'a' } } }], morningTime: '09:00', eveningTime: '21:00', timezone: 'Europe/Kyiv' } as never
const day = {
  day: new Date(2027, 0, 2), index: 5, key,
  tasks: [{ id: 't1' }, { id: 't2' }],
  sessions: [{ id: 'late', scheduledAt: '2027-01-02T19:30:00.000Z' }, { id: 'noon', scheduledAt: '2027-01-02T10:00:00.000Z' }],
} as never

function order(mode: 'week' | 'list', selected = key) {
  const markup = renderToStaticMarkup(<MemoryRouter><UserWeekView
    userWeekDays={[day]} userPresentationMode={mode} selectedUserDayKey={selected} expandedUserDayKeys={[key]}
    daySectionRefs={{ current: {} }} dailyCycle={dailyCycle} nearestSlotsMessage={null}
    toggleUserDay={() => {}} findNearestAvailableSlots={() => {}} nextPeriod={() => {}}
    renderUserTask={task => <i key={task.id}>#{task.id}</i>}
    renderUserSessionCard={session => <i key={session.id}>#{session.id}</i>}
    renderDailySessions={(dayKey, daytime, night) => <UserDailySessionRows dayKey={dayKey} selectedDayKey={selected} dailyCycle={dailyCycle} daytime={daytime} night={night} />}
  /></MemoryRouter>)
  return markup.match(/Ранкова сесія|Вечірня сесія|Підсумок дня|(?<=<i>)#\w+/g)
}

describe('order of the day in the user calendar', () => {
  it.each(['week', 'list'] as const)('goes morning, tasks and meetings, evening, summary in %s mode', mode => {
    expect(order(mode)).toEqual(['Ранкова сесія', '#t1', '#t2', '#noon', 'Вечірня сесія', '#late', 'Підсумок дня'])
  })

  it('keeps tasks and meetings on days without daily sessions', () => {
    expect(order('week', '2027-01-03')).toEqual(['#t1', '#t2', '#noon', '#late'])
  })
})
