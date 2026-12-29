/**
 * All texts of the «Мій шлях» screen and its popups.
 * Texts marked DRAFT are composed by the rules of the approved spec and wait for the coach's approval.
 */

export type PathPopupId = 'level' | 'points' | 'rhythm' | 'notCredited' | 'newLevel' | 'intro'

export interface PathPopupContent {
  title: string
  paragraphs: readonly string[]
  action: string
}

export const PATH_POPUPS: Readonly<Record<PathPopupId, PathPopupContent>> = {
  level: {
    title: 'Що таке рівень',
    paragraphs: [
      'Рівень показує, на якому етапі шляху ти зараз: СТАН, ЦІЛЬ, ВИБІР, РІШЕННЯ, ДІЯ.',
      'Рівень зростає разом з балами. Він нічого не блокує і нічого не забирає: це відмітка твого шляху.',
    ],
    action: 'Зрозуміло',
  },
  points: {
    title: 'За що нараховуються бали',
    paragraphs: [
      'Бали додаються за виконану дію: ранок, вечір, підсумок дня, мікрозавдання, Колесо балансу, розмова з коучем.',
      'Кожна подія зараховується один раз на день. Повторне збереження, редагування чи відкриття балів не дає. Бали ніколи не забираються.',
    ],
    action: 'Зрозуміло',
  },
  rhythm: {
    title: 'Що таке ритм',
    paragraphs: [
      'День у ритмі — це день, коли завершено хоча б одну сесію: ранок або вечір.',
      'Один пропущений день на тиждень ритм не зупиняє. Ритм зупиняється, якщо пропущено два дні поспіль. Тоді він починається знову, а твій рекорд зберігається.',
    ],
    action: 'Зрозуміло',
  },
  notCredited: {
    title: 'Чому бали не зараховано',
    paragraphs: [
      'Бали вже були зараховані за цю подію сьогодні: кожна подія рахується один раз на день.',
      'Незавершений вчорашній день можна завершити до 23:59 — бали будуть ті самі.',
    ],
    action: 'Зрозуміло',
  },
  newLevel: {
    title: 'Новий рівень',
    paragraphs: ['Ти дійшов до нового рівня. Це відмітка шляху: нічого не змінюється і нічого не блокується.'],
    action: 'Продовжити',
  },
  intro: {
    title: 'Твій шлях у балах',
    paragraphs: [
      'Ранок, вечір і підсумок дня додають бали. Бали складаються в рівні, а рівні — в етапи шляху.',
      'Тут завжди видно, скільки балів зараховано, за що і що далі. Пропуск нічого не забирає.',
    ],
    action: 'Почати',
  },
}

/** Ukrainian plural of «повний день»: 1 повний день, 2-4 повних дні, 5-20 повних днів, 21 повний день. */
export function fullDaysWord(count: number): string {
  const n = Math.abs(Math.trunc(count))
  const last = n % 10
  const lastTwo = n % 100
  if (last === 1 && lastTwo !== 11) return 'повний день'
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return 'повних дні'
  return 'повних днів'
}

export const PATH_TEXT = {
  screenTitle: 'Мій шлях',
  subtitle: 'Стан стає передбачуваним у ранку й вечорі',
  levelLabel: 'Рівень',
  pointsUnit: 'балів',
  leftToNext: (points: number, title: string) => `До рівня ${title} залишилось ${points} балів.`,
  approxDays: (days: number) => `Це приблизно ${days} ${fullDaysWord(days)}.`,
  lastLevel: 'Ти на останньому рівні шляху.',
  rhythmTitle: 'Ритм тижня',
  rhythmLabel: 'Ритм',
  rhythmCurrent: (days: number) => `У ритмі: ${days} дн.`,
  rhythmRecord: (days: number) => `Рекорд: ${days} дн.`,
  rhythmEmpty: 'Ритм почнеться з першого завершеного ранку або вечора.',
  milestonesTitle: 'Віхи ритму',
  howTitle: 'Як нараховуються бали',
  historyTitle: 'Історія балів',
  historyEmpty: 'Бали з’являться після першої завершеної сесії.',
  stagesTitle: 'Етапи шляху',
  credited: (points: number) => `Зараховано: +${points} балів`,
  close: 'Закрити',
} as const

export const PATH_HOW_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['Ранок завершено', '+5'],
  ['Вечір завершено', '+5'],
  ['День завершено', '+5'],
  ['Мікрозавдання', '+2, до 2 на день'],
  ['Колесо балансу', '+50, раз на 7 днів'],
  ['Розмова з коучем', '+5, раз на день'],
  ['Групова практика ФОКУС', '+20, до 40 на день'],
  ['Батл: участь / перемога', '+15 / +30'],
  ['Індивідуальна сесія', 'відзнака в історії'],
  ['Висновок після практики', 'відзнака в історії'],
  ['Ритм 7 / 14 / 30 / 100 днів', '+30 / +50 / +100 / +300'],
]

export const PATH_HISTORY_LABELS: Readonly<Record<string, string>> = {
  morning: 'Ранок завершено',
  evening: 'Вечір завершено',
  day: 'День завершено',
  action: 'Дія дня',
  microTask: 'Мікрозавдання',
  wheel: 'Колесо балансу',
  mentorChat: 'Розмова з коучем',
  rhythm: 'Віха ритму',
  battle: 'Батл',
  practice: 'Групова практика ФОКУС',
  individual: 'Індивідуальна сесія: відзнака',
  conclusion: 'Висновок після практики: відзнака',
  correction: 'Виправлення присутності',
  other: 'Нарахування',
}

/** Road of the path: order of levels, real-condition badges and rhythm milestones. */
export type RoadIconId =
  | 'eye' | 'sun' | 'moon' | 'steps' | 'calendar' | 'flame' | 'target' | 'wheel' | 'map' | 'scale'
  | 'chat' | 'pin' | 'flag' | 'bolt' | 'star' | 'crown'

export type RoadEntry =
  | { kind: 'level'; level: number; icon: RoadIconId }
  | { kind: 'badge'; key: 'morning' | 'evening' | 'fullDay' | 'wheel' | 'coach'; icon: RoadIconId }
  | { kind: 'rhythm'; days: number; icon: RoadIconId }

export const ROAD_ORDER: readonly RoadEntry[] = [
  { kind: 'level', level: 1, icon: 'eye' },
  { kind: 'badge', key: 'morning', icon: 'sun' },
  { kind: 'badge', key: 'evening', icon: 'moon' },
  { kind: 'level', level: 2, icon: 'steps' },
  { kind: 'badge', key: 'fullDay', icon: 'calendar' },
  { kind: 'rhythm', days: 7, icon: 'flame' },
  { kind: 'level', level: 3, icon: 'target' },
  { kind: 'badge', key: 'wheel', icon: 'wheel' },
  { kind: 'level', level: 4, icon: 'map' },
  { kind: 'rhythm', days: 14, icon: 'flame' },
  { kind: 'level', level: 5, icon: 'scale' },
  { kind: 'badge', key: 'coach', icon: 'chat' },
  { kind: 'level', level: 6, icon: 'pin' },
  { kind: 'rhythm', days: 30, icon: 'flame' },
  { kind: 'level', level: 7, icon: 'flag' },
  { kind: 'level', level: 8, icon: 'steps' },
  { kind: 'level', level: 9, icon: 'bolt' },
  { kind: 'level', level: 10, icon: 'star' },
  { kind: 'rhythm', days: 100, icon: 'crown' },
]

export const ROAD_BADGES = {
  morning: { title: 'Перший ранок', sub: 'Ранкова сесія', text: 'Відкривається, коли ти вперше завершуєш ранкову сесію.' },
  evening: { title: 'Перший вечір', sub: 'Вечірня сесія', text: 'Відкривається, коли ти вперше завершуєш вечірню сесію.' },
  fullDay: { title: 'Повний день', sub: 'Ранок, вечір, підсумок', text: 'Відкривається, коли в один день завершено ранок, вечір і підсумок дня.' },
  wheel: { title: 'Колесо балансу', sub: '+50 балів', text: 'Відкривається після першого заповнення Колеса балансу.' },
  coach: { title: 'Розмова з коучем', sub: 'Перша розмова', text: 'Відкривається після першої розмови з коучем.' },
} as const

/** Where a not-yet-received road item can be done right away. TODO(Nadya): confirm the targets for levels. */
export const ROAD_TARGETS = {
  morning: '/miniapp/daily-cycle?session=morning',
  evening: '/miniapp/daily-cycle?session=evening',
  fullDay: '/miniapp/daily-cycle',
  wheel: '/miniapp/tracker?panel=wheel',
  coach: '/miniapp/zoom-calendar',
  rhythm: '/miniapp/daily-cycle',
  levelByStage: {
    'СТАН': '/miniapp/daily-cycle',
    'ЦІЛЬ': '/miniapp/tracker?panel=web-map',
    'ВИБІР': '/miniapp/tracker?panel=web-map',
    'РІШЕННЯ': '/miniapp/mentor?section=tasks',
    'ДІЯ': '/miniapp/mentor?section=tasks',
  } as Readonly<Record<string, string>>,
} as const

export const ROAD_TEXT = {
  go: 'Перейти',
  received: 'Отримано',
  notReceived: 'Ще не отримано',
  here: 'ТИ ТУТ',
  toCurrent: 'До поточного',
  levelDone: 'Рівень відкрито.',
  levelOpen: (points: number) => (points > 0 ? `Потрібно ${points} балів.` : 'Рівень відкрито з першого дня.'),
  pointsLeft: (points: number) => `Ще ${points} балів.`,
  rhythmSub: (points: number) => `+${points} балів`,
  finishedTitle: 'Шлях пройдено',
  finishedText: 'Рівні завершено, бали й ритм продовжують рахуватись.',
  summaryTitle: 'Підсумок шляху',
  summaryText: 'Після останнього рівня відкриється підсумок усього шляху.',
  ok: 'Зрозуміло',
} as const

export const RHYTHM_TITLES: Readonly<Record<number, string>> = {
  7: 'Тиждень у ритмі',
  14: 'Два тижні',
  30: 'Місяць у ритмі',
  100: 'Сто днів',
}
