// backend/src/products/absystem/config/botFallbacks.ts
// Single source of the bot's replies when something did not work. Human wording, no technical or system phrases:
// the user always gets a calm sentence and a next step. Draft wording: the coach confirms the final text.
export const BOT_FALLBACK = {
  toast: 'Не відкрилось з першого разу. Натисни ще раз.',
  retry: 'Давай ще раз. Спробуй за мить.',
  noAccount: 'Давай підключимо акаунт заново. Натисни /start, і я проведу.',
  messageNotSent: 'Повідомлення не дійшло. Напиши, будь ласка, ще раз.',
  messageUnread: 'Це повідомлення не прочиталось. Напиши, будь ласка, ще раз.',
  voice: 'Голосове не прослухалось. Напиши, будь ласка, текстом.',
  file: 'Файл не відкрився. Надішли чек ще раз або напиши дані платежу текстом.',
  morningSession: 'Ранкову сесію можна продовжити в застосунку.',
  eveningSession: 'Вечірню сесію можна продовжити в застосунку.',
  accessCheck: 'Стан доступу оновиться за мить.',
  email: 'Email не збережено. Перевір адресу й надішли ще раз.',
  paymentDetailsResend: 'Реквізити не надіслались. Спробуй через меню «Я вже оплатив / оплатила».',
  action: 'Ця дія не спрацювала. Напиши ще раз.',
  continueChat: 'Давай продовжимо в чаті. Напиши мені повідомленням, що тобі потрібно зараз.',
  unknownAction: ['Такої дії тут немає.', 'Повертаю до поточного кроку.'],
  trialPayment: 'Оплата пробного Zoom зараз не відкрилась. Натисни ще раз.',
} as const
