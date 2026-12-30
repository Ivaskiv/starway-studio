import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { BOOKING_ACCESS_NOTICE } from '@/features/zoom/content/bookingLabels'

const read = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('booking access notice', () => {
  it('explains an expired access with its date and reassures that progress is kept', () => {
    const text = BOOKING_ACCESS_NOTICE.expired('1 листопада 2026 р.')
    expect(text).toContain('1 листопада 2026 р.')
    expect(text).toContain('збережені')
    expect(text).not.toMatch(/\bAI\b|помилк/i)
  })

  it('opens the plans page only from the notice button, never straight from booking', () => {
    const view = read('features/zoom/components/user/UserSessionsView.tsx')
    expect(view).toContain('showAccessNotice')
    expect(view).not.toMatch(/openPlans\(\)\s*\n\s*return/)
  })
})
