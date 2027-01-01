// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

const cancel = vi.hoisted(() => vi.fn(() => ({ unwrap: async () => ({}) })))
vi.mock('@/features/zoom/zoom.api', () => ({ useCancelZoomCommerceRequestMutation: () => [cancel, { isLoading: false }] }))

import { CancelRequestAction, canCancelRequest } from '@/features/zoom/components/calendar/CancelRequestAction'
import type { ZoomCalendarSession } from '@/features/zoom/zoom.types'

const session = {
  id: 's', type: 'individual', status: 'SCHEDULED', scheduledAt: '2099-01-02T13:00:00Z', commerceRequestId: 'r', commerceStatus: 'REQUESTED',
} as ZoomCalendarSession

it('cancels only after the second, explicit tap', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const press = (text: string) => act(async () => {
    [...host.querySelectorAll('button')].find(button => button.textContent === text)!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  document.body.append(host)
  await act(async () => root.render(<CancelRequestAction session={session} />))
  await press('Скасувати запит')
  expect(host.textContent).toContain('Скасувати запит на 15:00?')
  expect(cancel).not.toHaveBeenCalled()
  await press('Так, скасувати')
  expect(cancel).toHaveBeenCalledWith('r')
})

it('is not offered for a paid, finished or someone else’s session', () => {
  expect(canCancelRequest(session)).toBe(true)
  expect(canCancelRequest({ ...session, commerceStatus: 'PAID' })).toBe(false)
  expect(canCancelRequest({ ...session, commerceRequestId: null })).toBe(false)
  expect(canCancelRequest({ ...session, scheduledAt: '2020-01-01T00:00:00Z' })).toBe(false)
})
