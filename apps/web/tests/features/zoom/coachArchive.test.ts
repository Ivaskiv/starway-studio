import { expect, it, vi } from 'vitest'

vi.mock('@/features/subscription/utils/openExternalPaymentUrl', () => ({ openExternalPaymentUrl: vi.fn() }))
import { isArchivedCoachSession } from '@/features/zoom/components/coach/coachPanelPresentation'
import type { ZoomCalendarSession } from '@/features/zoom/zoom.types'

const archived = (patch: Partial<ZoomCalendarSession>) =>
  isArchivedCoachSession({ id: 's', status: 'SCHEDULED', ...patch } as ZoomCalendarSession)

it('keeps only live bookings and free slots among the active ones', () => {
  expect(archived({ status: 'CANCELLED' })).toBe(true)
  for (const commerceStatus of ['CANCELLED', 'REJECTED', 'EXPIRED'] as const) expect(archived({ commerceStatus })).toBe(true)
  for (const commerceStatus of ['REQUESTED', 'APPROVED_PENDING_PAYMENT', 'PAID', null] as const) expect(archived({ commerceStatus })).toBe(false)
  expect(archived({ status: 'COMPLETED' })).toBe(false)
})
