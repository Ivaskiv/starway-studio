/** Entry button of the user calendar: opens the choice of group practice, individual request or Zoom Battle. */
export const BOOKING_FAB_LABEL = 'Записатися на Zoom'

/** Shown instead of an instant jump to the plans page when booking needs ФОКУС access. Draft wording: TODO(coach) to confirm. */
export const BOOKING_ACCESS_NOTICE = {
  title: 'Запис на Zoom',
  expired: (date: string) => `Твій доступ до ФОКУСУ завершився ${date}. Усі твої дані, ритм і прогрес збережені. Щоб записатися на Zoom, продовж доступ.`,
  none: 'Запис на Zoom відкривається разом із ФОКУСОМ. Подивись, що входить у підписку, і обери формат, який тобі підходить.',
  plans: 'Подивитись тарифи',
  close: 'Закрити',
} as const

/** Individual request form. Draft wording: TODO(coach) to confirm. */
export const INDIVIDUAL_BOOKING_TEXT = {
  timeLabel: 'Час за Києвом',
  loadFailed: 'Час не завантажився. Спробуй ще раз.',
  retry: 'Оновити',
  nextFreeDay: 'Найближчий вільний день',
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
