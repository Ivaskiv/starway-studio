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
