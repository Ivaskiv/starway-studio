import { useState } from 'react'

import { useCreateProductPaymentMutation, useGetTestPaymentQuery } from '@/features/subscription/services/billing.api'
import { openExternalPaymentUrl } from '@/features/subscription/utils/openExternalPaymentUrl'

/** A real 1 UAH payment for FOCUS. The server shows it only to approved test accounts without active access. */
export function TestPaymentButton() {
  const { data } = useGetTestPaymentQuery(undefined, { refetchOnMountOrArgChange: true })
  const [createPayment, { isLoading }] = useCreateProductPaymentMutation()
  const [failed, setFailed] = useState(false)
  if (!data?.available) return null

  const pay = async () => {
    setFailed(false)
    try {
      const result = await createPayment({ productId: 'focus', planCode: '1month', testPayment: true }).unwrap()
      if (!('paymentUrl' in result)) return
      openExternalPaymentUrl(result.paymentUrl)
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" disabled={isLoading} onClick={() => void pay()} className="min-h-11 w-full rounded-xl border border-[var(--border-accent)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60">
        {isLoading ? 'ВІДКРИВАЄМО…' : 'ТЕСТОВА ОПЛАТА · 1 ГРН'}
      </button>
      {failed && <p role="alert" className="text-sm text-[var(--text-secondary)]">Оплата не відкрилася. Спробуй ще раз.</p>}
    </div>
  )
}
