const TICKET_ERROR_TEXT: Record<string, string> = {
  COMMERCE_ILLEGAL_TRANSITION: 'Цей запит уже оброблено.',
  COMMERCE_SLOT_PAST: 'Час цієї сесії вже минув.',
  COMMERCE_SLOT_OCCUPIED: 'На цей час уже є інша сесія. Відхили запит або узгодь інший час.',
  COMMERCE_PAYMENT_WINDOW_UNAVAILABLE: 'До сесії замало часу, щоб клієнт устиг оплатити.',
  COMMERCE_SESSION_MISMATCH: 'Сесію змінили або скасували. Онови календар.',
  WAYFORPAY_CONFIGURATION_MISSING: 'Оплату ще не підключено на сервері, тому запит лишився без змін. Після налаштування натисни «Підтвердити» ще раз.',
  COMMERCE_COACH_MISMATCH: 'Цей запит веде інший коуч.',
}

/** Tells the coach what exactly went wrong. The code lets support find the cause without server logs. */
export function describeTicketError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  const known = TICKET_ERROR_TEXT[message]
  if (known) return known

  const prismaCode = (error as { code?: unknown } | null)?.code
  const code = /^[A-Z][A-Z0-9_]{3,}/.exec(message)?.[0]
    ?? (typeof prismaCode === 'string' ? prismaCode : 'UNKNOWN')
  if (code.startsWith('WAYFORPAY')) {
    const reason = /reasonCode=(\w+)/.exec(message)?.[1]
    return `Платіжний сервіс не створив рахунок, тому клієнт ще не отримав оплату. Натисни «Підтвердити» ще раз. Код: ${code}${reason ? `, ${reason}` : ''}`
  }
  return `Дію не виконано. Код: ${code}`
}
