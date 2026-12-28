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

export const PATH_TEXT = {
  screenTitle: 'Мій шлях',
  levelLabel: 'Рівень',
  pointsUnit: 'балів',
  leftToNext: (points: number, title: string) => `До рівня ${title} залишилось ${points} балів.`,
  approxDays: (days: number) => (days === 1 ? 'Це приблизно один повний день.' : `Це приблизно ${days} повних дні.`),
  lastLevel: 'Ти на останньому рівні шляху.',
  rhythmTitle: 'Ритм тижня',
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
  other: 'Нарахування',
}
