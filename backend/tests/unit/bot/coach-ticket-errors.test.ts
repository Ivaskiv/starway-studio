import { expect, it } from 'vitest'
import { describeTicketError } from '@/bot/handlers/coach/ticketErrors.ts'

it('names the reason instead of a generic failure', () => {
  expect(describeTicketError(new Error('COMMERCE_ILLEGAL_TRANSITION'))).toBe('Цей запит уже оброблено.')
  expect(describeTicketError(new Error('WAYFORPAY_INVOICE_CREATION_FAILED: reasonCode=1113, reason=x')))
    .toContain('Код: WAYFORPAY_INVOICE_CREATION_FAILED, 1113')
  expect(describeTicketError(Object.assign(new Error('Transaction already closed'), { code: 'P2028' }))).toContain('Код: P2028')
  expect(describeTicketError(new Error('WAYFORPAY_CONFIGURATION_MISSING'))).toContain('запит лишився без змін')
  expect(describeTicketError(null)).toContain('UNKNOWN')
})
