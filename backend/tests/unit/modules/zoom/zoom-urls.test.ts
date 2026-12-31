import { describe, expect, it } from 'vitest'

import { buildZoomCalendarUrl } from '@/modules/zoom/urls.js'

describe('zoom calendar url date param', () => {
  it('adds a valid day and ignores garbage', () => {
    expect(buildZoomCalendarUrl({ date: '2027-01-02' })).toContain('date=2027-01-02')
    expect(buildZoomCalendarUrl({ date: 'tomorrow' })).not.toContain('date=')
  })
})
