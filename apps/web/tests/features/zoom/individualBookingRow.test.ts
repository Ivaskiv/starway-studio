import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { INDIVIDUAL_BOOKING_TEXT } from '@/features/zoom/content/bookingLabels'

const modal = readFileSync(join(process.cwd(), 'src/features/zoom/components/user/UserCreateModal.tsx'), 'utf8')
const panel = readFileSync(join(process.cwd(), 'src/features/zoom/UserZoomPanel.tsx'), 'utf8')

describe('individual booking time row', () => {
  it('shows only free slots in one scrollable row', () => {
    expect(modal).toContain('overflow-x-auto')
    expect(modal).toContain('.filter((slot) => slot.available)')
    expect(modal).not.toContain('grid grid-cols-2 gap-2" aria-label="Доступний час"')
  })

  it('opens on the nearest day with free hours', () => {
    expect(panel).toContain('day.availableCount > 0')
  })

  it('has no technical failure wording', () => {
    for (const text of Object.values(INDIVIDUAL_BOOKING_TEXT)) expect(text).not.toMatch(/Не вдалося/)
  })
})
