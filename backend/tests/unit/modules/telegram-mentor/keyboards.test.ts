import { describe, expect, it, vi } from 'vitest'

vi.mock('@/products/stankey/config/stankey.content.js', () => ({ stankeyContent: { telegram: { buttons: {} } } }))
import { getDevTestPaymentButton, withDevTestPaymentButton } from '@/modules/telegram-mentor/keyboards.js'

describe('legacy Telegram test payment', () => {
  it('never adds the real 1 UAH checkout without a recipient or purchase identity', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('TEST_PAYMENT_ENABLED', 'true')
    const rows = [[{ text: 'ОПЛАТИТИ', url: 'https://secure.wayforpay.com/checkout' }]]
    expect(withDevTestPaymentButton(rows)).toEqual(rows)
    expect(getDevTestPaymentButton()).toBeNull()
    vi.unstubAllEnvs()
  })
})
