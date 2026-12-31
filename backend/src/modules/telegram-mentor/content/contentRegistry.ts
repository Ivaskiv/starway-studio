import { BOT_FALLBACK } from '@/products/absystem/config/botFallbacks.js'
export const telegramContentRegistry = {
  routes: {
    startTestTriggers: ['почати тест', 'продовжити тут', 'пройти тест'],
    openFaqTriggers: ['задати питання'],
    focusPaymentTriggers: ['оплатити фокус'],
    alreadyPaidTriggers: ['я вже оплатив', 'я вже оплатила', 'я вже оплатив / оплатила'],
    helpTriggers: ['допомога', 'help', 'меню', 'що тут є'],
    cancelTriggers: ['скасувати', 'cancel'],
    greetingTriggers: ['привіт', 'добрий день', 'добрий вечір', 'добрий ранок'],
    subscriptionKeywords: ['моя', 'статус', 'покажи', 'яка', 'який'],
    focusInfoKeywords: ['хочу', 'цікаво', 'що', 'як', 'розкажи'],
    paymentIssueKeywords: ['проблем', 'не працю', 'помил', 'не проход', 'зняло', 'failed'],
  },
  intelligenceDetection: {
    memoryRequestTriggers: ['повтори', 'нагадай', 'покажи ще раз', 'що ти щойно', 'попередню відповідь'],
    followupTriggers: ['чому', 'поясни', 'розкажи', 'розкажи більше', 'як так'],
    personalSituationTriggers: ['не можу', 'боюсь', 'відкладаю', 'невизначеність', 'знаю але не', 'не знаю як почати'],
    focusRelatedTriggers: ['фокус', 'абсистем', 'absystem', 'стан', 'ціль', 'вибір', 'рішення', 'дія', 'ціна', 'коштує', 'скільки'],
    questionTriggers: ['як', 'де', 'що', 'коли'],
    smallTalkTriggers: ['привіт', 'дякую', 'спасибо', 'як дела', 'ок', 'окей'],
  },
  replies: {
    pendingNameGreeting: (name: string) =>
      `Приємно познайомитись, ${name}! 👋\n\nТепер давай почнемо тест.`,
    memoryFallback:
      'На жаль, не бачу попередньої відповіді. Сформулюй питання ще раз.',
    smallTalkGreeting: 'Привіт',
    smallTalkThanks: 'Будь ласка.',
    smallTalkHowAreYou: 'Добре. Чим допомогти?',
    scopeFallback:
      'Дякую за твоє повідомлення. Тут я допомагаю з ФОКУСОМ, Zoom-практиками і твоїм прогресом. Відкрий головне меню, і я покажу, з чого почати.',
    personalSituation: [
      'Це саме те, з чим допомагає ФОКУС.',
      'За 4 практики на тиждень ти розбираєш свою ситуацію через СТАН → ЦІЛЬ → ВИБІР → РІШЕННЯ → ДІЯ.',
      '',
      'Перші зміни видно вже за місяць.',
      'Хочеш записатися на безплатну демо-сесію?',
    ].join('\n'),
    unknownIntent: 'Здається, я не до кінця зрозумів. Можеш переформулювати?',
    trialZoomCheckout:
      'Пробний Zoom — 1 грн.\n\nПісля підтвердженої оплати ти зможеш обрати одну групову Zoom-практику.',
    trialZoomAlreadyUsed: 'Пробний Zoom ти вже використала. Далі можна продовжити з ФОКУСОМ.',
    trialZoomCheckoutUnavailable:
      BOT_FALLBACK.trialPayment,
  },
  buttons: {
    openStarway: 'ВІДКРИТИ STARWAY',
    bookDemo: 'ЗАПИСАТИСЯ НА ДЕМО',
    contactNadya: 'НАПИСАТИ НАДІ',
    openFocus: 'ДІЗНАТИСЬ ПРО ФОКУС',
    openAbsystem: 'ВІДКРИТИ ABSYSTEM',
    chooseZoomDay: '🗓️ КАЛЕНДАР ПОДІЙ',
    focusChannel: 'ПЕРЕЙТИ В КАНАЛ ФОКУС',
    trialZoom: 'ПРОБНИЙ ZOOM — 1 ГРН',
    continueTask: '▶️ ПРОДОВЖИТИ',
    dismissTask: '✕ ЗАКРИТИ',
  },
  zoomCommerce: {
    approvalPendingHeading: '🕒 ОЧІКУЄ ОПЛАТИ',
    approvalPendingBody:
      'Коуч погодив твій запит. Сесія буде підтверджена після успішної оплати.',
    approvalOpsHeading: '✅ ЗАПИТ СХВАЛЕНО',
    approvalOpsStatus: '🕒 Статус: ОЧІКУЄ ОПЛАТИ',
    paidHeading: '✅ ОПЛАТУ ПІДТВЕРДЖЕНО',
    paidStatus: 'Статус: ОПЛАЧЕНО',
    confirmedBooking: 'Запис підтверджено.',
    paymentReminderHeading: 'НАГАДУВАННЯ ПРО ОПЛАТУ.',
    paymentReminderBody: 'Твою індивідуальну Zoom-сесію погоджено, але оплату ще не підтверджено.',
    paymentReminderKeepSlot: 'Щоб зберегти слот, заверши оплату.',
    paymentReminderCta: 'ОПЛАТИТИ',
    expirationBody: 'Час на оплату завершився. Слот звільнено.',
    expirationChooseTimeCta: 'ОБРАТИ ІНШИЙ ЧАС',
    paymentSupportCta: 'ПІДТРИМКА ЩОДО ОПЛАТИ',
  },
  system: {
    telegramIntelligenceConversationTitle: 'telegram-intelligence',
    telegramIntelligenceSource: 'telegram-intelligence',
  },
} as const
