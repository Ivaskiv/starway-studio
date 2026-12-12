import { describe, expect, it } from 'vitest'

import { verifySignature } from '@/modules/subscriptions/payments/wayforpay/signature.js'
import { createHmac } from 'node:crypto'
import { vi } from 'vitest'

describe('WayForPay callback signature verification', () => {
  it('rejects an unsigned callback in development mode', () => {
    const previousNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'development'

    expect(verifySignature({
      order_reference: 'zoom_commerce_individual_123',
      amount: 60,
      currency: 'EUR',
      product_name: ['Індивідуальна Zoom-сесія'],
      product_count: [1],
      product_price: [60],
      transaction_status: 'Approved',
    })).toBe(false)

    process.env.NODE_ENV = previousNodeEnv
  })
})

it('authenticates the official callback fields and rejects tampering', async () => {
  vi.stubEnv('WAYFORPAY_MERCHANT', 'test_merchant')
  vi.stubEnv('WAYFORPAY_SECRET', 'test_secret')
  vi.resetModules()
  const { verifySignature: verify } = await import('@/modules/subscriptions/payments/wayforpay/signature.js')
  const signed = {
    merchantAccount: 'test_merchant', orderReference: 'order-1', amount: '1120.00', currency: 'UAH',
    authCode: '123456', cardPan: '42****42', transactionStatus: 'Approved', reasonCode: 1100,
    merchantSignature: createHmac('md5', 'test_secret').update('test_merchant;order-1;1120.00;UAH;123456;42****42;Approved;1100').digest('hex'),
  }
  expect(verify(signed)).toBe(true)
  for (const change of [{ transactionStatus: 'Declined' }, { transaction_status: 'Declined' }, { orderReference: 'other' }, { order_reference: 'other' }, { amount: '1121.00' }, { currency: 'EUR' }, { reasonCode: undefined }, { cardPan: undefined }]) {
    expect(verify({ ...signed, ...change })).toBe(false)
  }
  const declined = { ...signed, transactionStatus: 'Declined', merchantSignature: createHmac('md5', 'test_secret').update('test_merchant;order-1;1120.00;UAH;123456;42****42;Declined;1100').digest('hex') }
  expect(verify(declined)).toBe(true)
  expect(verify({ ...declined, transactionStatus: 'Approved' })).toBe(false)
  vi.unstubAllEnvs()
})
