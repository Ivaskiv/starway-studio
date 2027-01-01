import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('@/features/subscription/utils/openExternalPaymentUrl', () => ({ openExternalPaymentUrl: vi.fn() }))

import { PendingPaymentAction } from '@/features/zoom/components/calendar/PendingPaymentAction'
import type { ZoomCalendarSession } from '@/features/zoom/zoom.types'

const now = Date.parse('2027-01-01T12:30:00Z')
const render = (patch: Partial<ZoomCalendarSession> = {}) => renderToStaticMarkup(<PendingPaymentAction now={now} session={{
  id: 's', topic: 'Індивідуальна сесія', type: 'individual', status: 'SCHEDULED', scheduledAt: '2027-01-02T09:00:00Z',
  commerceStatus: 'APPROVED_PENDING_PAYMENT', isMyPendingPayment: true, checkoutUrl: 'https://pay', priceCents: 6000,
  currency: 'EUR', paymentDeadline: '2027-01-01T13:30:00Z', ...patch,
} as ZoomCalendarSession} />)

it('says that payment is expected, until when, and offers the button', () => {
  const html = render()
  expect(html).toContain('Очікується оплата')
  expect(html).toContain('до 15:30 за Києвом')
  expect(html).toMatch(/<button[^>]*>Оплатити 60 €/)
  expect(render({ priceCents: undefined })).toContain('Перейти до оплати')
})

it('has no pay button after the deadline and nothing for other states or people', () => {
  expect(render({ paymentDeadline: '2027-01-01T12:00:00Z' })).not.toContain('<button')
  expect(render({ commerceStatus: 'REQUESTED' })).toBe('')
  expect(render({ isMyPendingPayment: false })).toBe('')
})
