/** Entry button of the user calendar: opens the choice of group practice, individual request or Zoom Battle. */
export const BOOKING_FAB_LABEL = 'Записатися на Zoom'

/** Choice of a session type. Only the group practice needs ФОКУС; the rest are paid on their own. Draft wording: TODO(coach) to confirm. */
export const BOOKING_MENU_TEXT = {
  groupIncluded: 'Входить у твій ФОКУС',
  groupNeedsFocus: 'Входить у підписку ФОКУС',
  individual: 'Без підписки. Оплата окремо, після підтвердження коуча',
  battle: 'Поєдинок цілей з іншим учасником',
} as const

/** Shown instead of an instant jump to the plans page when a group practice needs ФОКУС access. Draft wording: TODO(coach) to confirm. */
export const BOOKING_ACCESS_NOTICE = {
  title: 'Групова практика',
  expired: (date: string) => `Твій доступ до ФОКУСУ завершився ${date}. Усі твої дані, ритм і прогрес збережені. Щоб записатися на групову практику, продовж доступ. Індивідуальна сесія доступна і без підписки.`,
  none: 'Групові практики входять у ФОКУС. Подивись, що є в підписці, або запишись на індивідуальну сесію: вона доступна без підписки й оплачується окремо.',
  plans: 'Подивитись тарифи',
  individual: 'Індивідуальна сесія',
  close: 'Закрити',
} as const

/** Individual request form. Draft wording: TODO(coach) to confirm. */
export const INDIVIDUAL_BOOKING_TEXT = {
  timeLabel: 'Час за Києвом',
  loadFailed: 'Час не завантажився. Спробуй ще раз.',
  retry: 'Оновити',
  nextFreeDay: 'Найближчий вільний день',
  busy: 'зайнято',
  dayPartLabel: 'Частина дня',
  dayParts: { morning: 'Ранок', day: 'День', evening: 'Вечір' },
  lastStartBefore: (time: string) => `Останній початок перед цією сесією: ${time}`,
  fullHourHint: 'Сесія триває 60 хвилин. Показано лише час, коли в коуча вільна вся година.',
  dayOff: 'У коуча вихідний. Запит можна надіслати: коуч підтвердить його або запропонує інший день на цей самий час.',
  createFailed: 'Запит не відправився. Спробуй ще раз.',
  submit: 'Записатися',
  submitting: 'Відправляю…',
} as const

/** Shown after an individual request is sent. Draft wording: TODO(coach) to confirm. */
export const INDIVIDUAL_BOOKING_SUCCESS = {
  title: 'Запит на індивідуальну сесію надіслано',
  when: (date: string, time: string) => `${date} · ${time}`,
  confirmation: 'Коуч підтвердить запис. Після підтвердження стане активною оплата, і ми повідомимо тебе.',
  showInCalendar: 'Показати в календарі',
  close: 'Закрити',
} as const
