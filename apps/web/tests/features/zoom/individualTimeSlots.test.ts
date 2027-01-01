import { expect, it } from 'vitest'
import { groupIndividualTimeSlots } from '@/features/zoom/utils/individualTimeSlots'

const at = (time: string) => new Date(`2027-01-02T${time}:00+02:00`)
/** The coach's day 09:00–14:00 with the given sessions, the way the server answers. */
function day(sessions: string[]) {
  const slots = []
  for (let value = at('09:00').getTime(); value <= at('13:00').getTime(); value += 15 * 60_000) {
    const busy = sessions.map(time => at(time).getTime()).find(start => value < start + 3_600_000 && value + 3_600_000 > start)
    slots.push({
      scheduledAt: new Date(value).toISOString(), available: busy === undefined, reason: null,
      ...(busy === undefined ? {} : { busyFrom: new Date(busy).toISOString(), busyTo: new Date(busy + 3_600_000).toISOString() }),
    })
  }
  return groupIndividualTimeSlots(slots, at('08:00').getTime())
}
const freeTimes = (parts: ReturnType<typeof day>) =>
  parts.flatMap(part => part.rows.flatMap(row => row.kind === 'hour' ? row.slots.map(slot => slot.time) : []))

it('shows one 11:00–12:00 card and offers no start that would not fit a full hour', () => {
  const parts = day(['11:00'])
  const busy = parts[0]!.rows.filter(row => row.kind === 'busy')
  expect(busy).toMatchObject([{ from: '11:00', to: '12:00', lastStartBefore: '10:00' }])
  expect(freeTimes(parts)).toEqual(['09:00', '09:15', '09:30', '09:45', '10:00', '12:00', '12:15', '12:30', '12:45', '13:00'])
})

it('joins back-to-back sessions and keeps the quarter column', () => {
  const parts = day(['10:15', '11:15'])
  expect(parts[0]!.rows.filter(row => row.kind === 'busy')).toMatchObject([{ from: '10:15', to: '12:15', lastStartBefore: '09:15' }])
  expect(parts[1]!.rows[0]).toMatchObject({ kind: 'hour', slots: [{ time: '12:15', column: 2 }, { time: '12:30' }, { time: '12:45' }] })
})
