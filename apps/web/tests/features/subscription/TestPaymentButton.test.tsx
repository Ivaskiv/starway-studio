// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ available: true, pay: vi.fn(), open: vi.fn() }))
vi.mock('@/features/subscription/services/billing.api', () => ({
  useGetTestPaymentQuery: () => ({ data: { available: mock.available } }),
  useCreateProductPaymentMutation: () => [mock.pay, { isLoading: false }],
}))
vi.mock('@/features/subscription/utils/openExternalPaymentUrl', () => ({ openExternalPaymentUrl: mock.open }))
import { TestPaymentButton } from '@/features/subscription/components/TestPaymentButton'

describe('test payment button', () => {
  beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; vi.clearAllMocks() })
  it('is absent for ordinary clients', async () => {
    mock.available = false
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<TestPaymentButton />))
    expect(container.innerHTML).toBe('')
    await act(async () => root.unmount())
  })
  it('opens the real payment page for an approved test account', async () => {
    mock.available = true
    mock.pay.mockReturnValue({ unwrap: () => Promise.resolve({ paymentUrl: 'https://pay.example/1' }) })
    const container = document.createElement('div'); const root = createRoot(container)
    await act(async () => root.render(<TestPaymentButton />))
    await act(async () => container.querySelector('button')!.click())
    expect(mock.pay).toHaveBeenCalledWith({ productId: 'focus', planCode: '1month', testPayment: true })
    expect(mock.open).toHaveBeenCalledWith('https://pay.example/1')
    await act(async () => root.unmount())
  })
})
