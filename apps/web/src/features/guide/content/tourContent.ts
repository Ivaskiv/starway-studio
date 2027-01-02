/**
 * Mini App guide: one content file for the live tour, the first steps, today's notes and the questions.
 * TODO(coach): wording is a proposal and must be approved before release.
 */
export const TOUR_EXCURSION = 'tour'

/** Working name of the guide: single constant, final name is agreed with the coach. */
export const GUIDE_NAME = 'Вега'

export interface TourStep {
  id: string
  title: string
  lines: readonly string[]
  /** Real screen the step is shown on. */
  route: string
  /** What to highlight: the first selector found on the page wins; none means the bubble stays in the middle. */
  at: readonly string[]
}

const CALENDAR = '/miniapp/zoom-calendar'

export const TOUR_TEXT = {
  next: 'Далі',
  start: 'Почати',
  back: 'Назад',
  skip: 'Пропустити',
  fold: 'Згорнути',
  unfold: 'Показати підказку',
  done: 'Зрозуміло',
  label: 'Екскурсія по застосунку',
  counter: (step: number, total: number) => `${step} з ${total}`,
  profileRowTitle: 'Екскурсія по застосунку',
  profileRowSub: 'Коротко про розділи',
  devButton: 'Екскурсія',
  assistantGreeting: `Привіт. Я ${GUIDE_NAME}. Допоможу пройти шлях до результату.`,
  assistantChip: 'Що тут є',
  speak: 'Озвучити',
  speakStop: 'Зупинити',
} as const

export const TOUR_STEPS: readonly TourStep[] = [
  { id: 'welcome', title: `Привіт, я ${GUIDE_NAME}`, route: CALENDAR, at: [], lines: [
    'Проведу справжніми екранами й покажу, де що натискати. Це до двох хвилин.',
    'Ве́га: одна з найяскравіших зір нічного неба. Тут я твій орієнтир.',
  ] },
  { id: 'calendar', title: 'Календар: твій день', route: CALENDAR, at: ['[data-miniapp-tab="home"]'], lines: [
    'Тут усе по днях: ранок, завдання, вечір і Zoom.',
    'Жовтий чекає тебе, зелений виконано, блакитний ще попереду.',
  ] },
  { id: 'day', title: 'Ранок і вечір', route: CALENDAR, at: ['[data-daily-session="morning"]', '[data-miniapp-tab="home"]'], lines: [
    'Натисни картку, і відкриються питання. Відповіді зберігаються після кожного кроку, тож можна зупинитися й повернутися.',
  ] },
  { id: 'tasks', title: 'Завдання дня', route: CALENDAR, at: ['[data-user-calendar-task]', '[data-daily-session="morning"]', '[data-miniapp-tab="home"]'], lines: [
    'З’являються після ранкових відповідей і стоять між ранком і вечором. Достатньо одного маленького кроку.',
  ] },
  { id: 'booking', title: 'Запис на Zoom', route: CALENDAR, at: ['[data-user-booking-fab]'], lines: [
    'Ця кнопка записує на групову практику або індивідуальну сесію. Підтверджений запис одразу буде в календарі.',
  ] },
  { id: 'focus', title: 'ФОКУС', route: '/miniapp/focus', at: ['[data-miniapp-tab="focus"]'], lines: [
    'Твій тест, результат і тижнева Zoom-практика з коучем.',
  ] },
  { id: 'absystem', title: 'ABSYSTEM', route: '/miniapp/tracker', at: ['[data-miniapp-tab="tracker"]'], lines: [
    'Твій шлях: Колесо балансу, WEB-карта, день і прогрес.',
  ] },
  { id: 'wheel', title: 'Колесо балансу', route: '/miniapp/tracker?panel=wheel', at: ['[data-guide="wheel"]', '[data-miniapp-tab="tracker"]'], lines: [
    'Оціни 8 сфер, і побачиш картину цілком: аналіз, порівняння з минулим разом і PDF.',
  ] },
  { id: 'journal', title: 'Щоденник', route: '/miniapp/journal', at: ['[data-guide="journal"]'], lines: [
    'Відповіді, завдання й підсумки за кожен день. Звідси теж можна відповісти за сьогодні.',
  ] },
  { id: 'coach', title: 'КОУЧ', route: '/miniapp/mentor', at: ['[data-guide="coach-input"]', '[data-miniapp-tab="ai"]'], lines: [
    'Напиши думку чи питання своїми словами, і підкажемо наступний крок.',
  ] },
  { id: 'profile', title: 'ПРОФІЛЬ', route: '/miniapp/profile', at: ['[data-profile-list]', '[data-miniapp-tab="profile"]'], lines: [
    'Мій шлях, підписка, налаштування нагадувань і ця екскурсія.',
  ] },
  { id: 'done', title: 'Я поруч', route: CALENDAR, at: ['[data-guide="launcher"]'], lines: [
    'Натисни на зірку будь-коли: покажу, що важливо зараз, перші кроки й відповіді на питання.',
  ] },
]

export const ASSISTANT_TEXT = {
  open: `Відкрити гіда: ${GUIDE_NAME}`,
  badge: (count: number) => `Важливо зараз: ${count}`,
  subtitle: 'Підкажу, що далі, і покажу, де це.',
  close: 'Закрити',
  nowTitle: 'Зараз',
  nowEmpty: 'На зараз усе зроблено. Можна просто побути в цьому дні.',
  loading: 'Дивлюся, що в тебе сьогодні…',
  failed: 'Не вдалося завантажити твій день. Екскурсія й відповіді працюють.',
  retry: 'Спробувати ще раз',
  stepsTitle: 'Перші кроки',
  go: 'Перейти',
  questionsTitle: 'Як це працює',
  show: 'Показати на екрані',
  tour: 'Екскурсія по застосунку',
  tourResume: (step: number) => `Продовжити екскурсію з кроку ${step}`,
  coach: 'Написати коучу',
} as const

export interface GuideQuestion {
  id: string
  question: string
  answer: string
  /** Tour step that shows the place on the real screen. */
  step: string
}

export const GUIDE_QUESTIONS: readonly GuideQuestion[] = [
  { id: 'answer', question: 'Де відповісти на питання дня?', step: 'day', answer: 'У Календарі відкрий сьогодні й натисни «Ранкова сесія» або «Вечірня сесія». За вчора теж можна відповісти.' },
  { id: 'tasks', question: 'Звідки беруться завдання?', step: 'tasks', answer: 'Вони з’являються після ранкових відповідей. О 14:00 прийде одне нагадування, якщо жодного ще не почато.' },
  { id: 'booking', question: 'Як записатися на Zoom?', step: 'booking', answer: 'Натисни «Записатися на Zoom» у Календарі, вибери групову практику чи індивідуальну сесію, день і час. Запит на індивідуальну сесію підтверджує коуч.' },
  { id: 'wheel', question: 'Як часто проходити Колесо?', step: 'wheel', answer: 'Раз на місяць зручно побачити зміни. Кожне колесо зберігається, і нове порівнюється з попереднім.' },
  { id: 'journal', question: 'Де мої минулі відповіді?', step: 'journal', answer: 'У щоденнику: вибери день стрілками, і побачиш відповіді, завдання й підсумок.' },
  { id: 'reminders', question: 'Де змінити час нагадувань?', step: 'profile', answer: 'У Профілі відкрий «Налаштування».' },
]
