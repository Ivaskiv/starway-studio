/**
 * Mini App tour: one excursion, one content file.
 * TODO(coach): wording is a proposal and must be approved before release.
 */
export const TOUR_EXCURSION = 'tour'

/** Working name of the guide: single constant, final name is agreed with the coach. */
export const GUIDE_NAME = 'Вега'

export interface TourStep {
  id: string
  title: string
  lines: readonly string[]
}

export const TOUR_TEXT = {
  next: 'Далі',
  back: 'Назад',
  skip: 'Пропустити',
  done: 'Зрозуміло',
  profileRowTitle: 'Екскурсія по застосунку',
  profileRowSub: 'Коротко про розділи',
  devButton: 'Екскурсія',
  assistantGreeting: `Привіт. Я ${GUIDE_NAME}. Допоможу пройти шлях до результату.`,
  assistantChip: 'Що тут є',
  speak: 'Озвучити',
  speakStop: 'Зупинити',
} as const

export const TOUR_STEPS: readonly TourStep[] = [
  { id: 'welcome', title: `Привіт, я ${GUIDE_NAME}`, lines: [
    'Покажу за хвилину, що тут де. Екскурсію можна пропустити й запустити знову в Профілі.',
    'Ве́га: одна з найяскравіших зір нічного неба, зоря сузір’я Ліри. Для тебе я буду орієнтиром у застосунку.',
  ],
  },
  { id: 'focus', title: 'ФОКУС', lines: ['Тижнева Zoom-практика з коучем. Тут запис на сесію і твоє місце в групі.'] },
  { id: 'absystem', title: 'ABSYSTEM', lines: ['Твій щоденний ритм і прогрес: ранкова та вечірня сесії, дії дня.'] },
  {
    id: 'calendar',
    title: 'Календар',
    lines: [
      'Усі сесії й завдання по днях. Колір показує стан.',
      'Жовтий: чекає тебе. Зелений: виконано. Блакитний: ще попереду. Сірий: пропущено. Червоний: скасовано.',
    ],
  },
  { id: 'coach', title: 'КОУЧ', lines: ['Напиши думку чи питання, і ми підкажемо наступний крок.'] },
  { id: 'profile', title: 'ПРОФІЛЬ', lines: ['Мій шлях, підписка й налаштування. Тут же можна ще раз запустити екскурсію.'] },
]
