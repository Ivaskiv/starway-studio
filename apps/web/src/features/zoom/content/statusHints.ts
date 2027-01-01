/**
 * Explanations behind the coloured status icons of the calendar.
 * TODO(coach): wording is a proposal and must be approved before release.
 */
export const STATUS_HINTS: Readonly<Record<string, string>> = {
  'Виконано': 'Дію виконано.',
  'Заплановано': 'Сесія ще попереду.',
  'Очікує відповіді': 'Сесія вже відкрита. Відповіді чекають на тебе.',
  'У процесі': 'Відповіді вже збережені. Можна продовжити з того ж місця.',
  'Активне': 'Завдання відкрите. Його можна виконати або пропустити.',
  'Пропущено': 'Це завдання пропущено.',
  'Прострочено': 'Час на це завдання минув.',
  'ОЧІКУЄ ДІЇ КОУЧА': 'Коуч має схвалити або відхилити запит. Оплата стане доступною лише після схвалення.',
  'ОЧІКУЄ ОПЛАТИ': 'Коуч підтвердив запит. Заверши оплату до вказаного часу.',
  'ОПЛАЧЕНО': 'Оплату отримано, час за тобою.',
  'ЗАПИТ ЗАКРИТО': 'Запит закрито: час сесії минув без підтвердження або оплати. Можна обрати інший час.',
  'СКАСОВАНО': 'Запит скасовано.',
  'ВІДХИЛЕНО': 'Коуч відхилив запит на цей час. Можна обрати інший.',
}

/** Shown on the card itself while a confirmed session waits for payment. Draft wording: TODO(coach) to confirm. */
export const PENDING_PAYMENT_TEXT = {
  title: 'Коуч підтвердив. Очікується оплата',
  until: (time: string) => `Час за тобою до ${time} за Києвом`,
  pay: (amount: string | null) => amount ? `Оплатити ${amount}` : 'Перейти до оплати',
  late: 'Час на оплату минув. Обери інший час для сесії.',
} as const

/** Short line for the card; the full explanation stays behind the status icon. */
export const PENDING_COACH_TEXT = 'Чекаємо на підтвердження коуча'

/** Cancelling an unpaid individual request from its card. Draft wording: TODO(coach) to confirm. */
export const CANCEL_REQUEST_TEXT = {
  open: 'Скасувати запит',
  question: (time: string) => `Скасувати запит на ${time}?`,
  consequence: 'Час звільниться, коуч отримає повідомлення.',
  keep: 'Залишити',
  confirm: 'Так, скасувати',
  cancelling: 'Скасовую…',
  failed: 'Запит не скасувався. Спробуй ще раз.',
} as const
