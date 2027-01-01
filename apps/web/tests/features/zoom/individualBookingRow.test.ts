import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { INDIVIDUAL_BOOKING_TEXT } from '@/features/zoom/content/bookingLabels'

const modal = readFileSync(join(process.cwd(), 'src/features/zoom/components/user/UserCreateModal.tsx'), 'utf8')
const panel = readFileSync(join(process.cwd(), 'src/features/zoom/UserZoomPanel.tsx'), 'utf8')

describe('individual booking time row', () => {
  it('shows every slot in one scrollable row and shades the busy ones', () => {
    expect(modal).toContain('overflow-x-auto')
    expect(modal).toContain('disabled={!slot.available}')
    expect(modal).toContain('INDIVIDUAL_BOOKING_TEXT.busy')
    expect(modal).not.toContain('grid grid-cols-2 gap-2" aria-label="Доступний час"')
  })

  it('opens on the nearest day with free hours', () => {
    expect(panel).toContain('day.availableCount > 0')
  })

  it('has no technical failure wording', () => {
    for (const text of Object.values(INDIVIDUAL_BOOKING_TEXT)) expect(text).not.toMatch(/Не вдалося/)
  })
})

describe('individual booking success', () => {
  const view = readFileSync(join(process.cwd(), 'src/features/zoom/components/user/UserSessionsView.tsx'), 'utf8')
  const calendar = readFileSync(join(process.cwd(), 'src/features/zoom/components/calendar/Calendar.tsx'), 'utf8')
  const row = readFileSync(join(process.cwd(), 'src/features/zoom/components/calendar/UserSessionRow.tsx'), 'utf8')

  it('shows a success modal and opens the booked day in the calendar', () => {
    expect(panel).toContain('setBookingSuccess(')
    expect(view).toContain('IndividualBookingSuccess')
    expect(view).toContain('focusDateKey={focusDateKey}')
    expect(calendar).toContain('focusDateKey')
  })

  it('does not repeat the type caption and explains the pending coach step', () => {
    expect(row).toContain('showMeta')
    expect(row).toContain('pendingCoachHint')
  })
})
