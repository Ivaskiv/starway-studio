import { blockquote, bold, escapeTelegramHtml } from '../telegram/html.js'

/** Morning message: wording and coach phrases approved by the coach on 2027-01-01. No data access here. */
export type MorningPoint = 'state' | 'goal' | 'choice' | 'decision' | 'action'

export interface MorningFacts {
  name: string | null
  /** Journal day, YYYY-MM-DD. Picks the phrase of the day. */
  day: string
  isFirst: boolean
  askRhythm: boolean
  practice: { time: string; question: string | null } | null
  /** null means yesterday had no answers at all. */
  yesterday: { win: string | null; tasksDone: number; tasksTotal: number } | null
  nextStep: string | null
  point: { key: MorningPoint; title: string } | null
  goal: string | null
}

export interface MorningMessage {
  title: string
  body: string
  html: string
  button: string | null
}

const COACH_PHRASES: ReadonlyArray<{ point: MorningPoint; text: string }> = [
  { point: 'state', text: 'Спершу стан, потім рішення. Інакше вирішує втома.' },
  { point: 'goal', text: 'Твоя ціль не потребує пояснень для інших.' },
  { point: 'choice', text: 'Обрати одне не означає втратити решту.' },
  { point: 'decision', text: 'Рішення вже є. Сьогодні йому потрібне місце в календарі.' },
  { point: 'action', text: 'Ясність приходить після кроку, а не перед ним.' },
  { point: 'state', text: 'Втома не означає, що ціль чужа. Ресурс треба повернути.' },
  { point: 'goal', text: 'Якщо ціль звучить чужим голосом, крок буде важким.' },
  { point: 'choice', text: 'Невибраний варіант теж забирає сили.' },
  { point: 'decision', text: 'Сумнів після рішення не скасовує рішення.' },
  { point: 'action', text: 'Маленька дія сьогодні чесніша за великий план на понеділок.' },
]

export const MORNING_RHYTHM_OPTIONS = [
  { mode: 'daily', label: 'Щодня', saved: 'Добре, зустрічаємось щоранку' },
  { mode: 'weekdays', label: 'У будні', saved: 'Добре, пишу з понеділка по п’ятницю' },
  { mode: 'pause', label: 'Пауза на тиждень', saved: 'Пауза до {date}. Контекст збережено' },
] as const
export type MorningRhythmMode = (typeof MORNING_RHYTHM_OPTIONS)[number]['mode']
export const MORNING_RHYTHM_CALLBACK_PREFIX = 'morning_rhythm:'
/** Buttons of a test sample: they show the confirmation but never change anyone's rhythm. */
export const MORNING_RHYTHM_TEST_PREFIX = 'test_'

export function getRhythmSavedText(mode: string, now = new Date()): string | null {
  const option = MORNING_RHYTHM_OPTIONS.find(item => item.mode === mode)
  const until = new Date(now.getTime() + 7 * 86_400_000)
  return option?.saved.replace('{date}', until.toLocaleDateString('uk-UA', {
    timeZone: 'Europe/Kyiv', day: 'numeric', month: 'long',
  })) ?? null
}

const QUOTE_LIMIT = 140

function shorten(value: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > QUOTE_LIMIT ? `${text.slice(0, QUOTE_LIMIT - 1).trimEnd()}…` : text
}

/** One phrase a day, no repeats until the whole list is used; the cycle starts with the person's own point. */
export function pickCoachPhrase(day: string, point: MorningPoint | null): string {
  const own = COACH_PHRASES.filter(phrase => phrase.point === point)
  const ordered = [...own, ...COACH_PHRASES.filter(phrase => phrase.point !== point)]
  const dayNumber = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
  return ordered[dayNumber % ordered.length]!.text
}

export function buildMorningMessage(facts: MorningFacts): MorningMessage {
  const address = (rest: string) => facts.name
    ? `${facts.name}, ${rest}`
    : `${rest.charAt(0).toUpperCase()}${rest.slice(1)}`
  const fact = (value: string) => `• ${escapeTelegramHtml(value)}`
  const quoted = (value: string) => `«${shorten(value)}»`
  const compose = (title: string, blocks: Array<string | null>, button: string | null, body: string): MorningMessage => ({
    title,
    body,
    html: [bold(title), ...blocks].filter(Boolean).join('\n\n'),
    button,
  })
  const phrase = pickCoachPhrase(facts.day, facts.point?.key ?? null)
  const quote = blockquote(phrase)

  if (facts.askRhythm) {
    const text = 'Твій контекст збережено, починати спочатку не потрібно. Коли тобі зручно отримувати ранкові повідомлення?'
    return compose(address('підберемо зручний ритм?'), [text], null, text)
  }
  if (facts.isFirst) {
    const text = 'Шість коротких питань задають напрямок дня. Увечері побачиш, що з цього справдилось.'
    return compose(address('це твій перший ранок у Starway'), [text], 'Почати ранок', text)
  }
  if (facts.practice) {
    const lines = [
      fact(`${facts.practice.time} за Києвом, Zoom`),
      facts.practice.question ? fact(`Твоє питання: ${quoted(facts.practice.question)}`) : null,
    ].filter(Boolean).join('\n')
    return compose(address('сьогодні практика'), [lines, quote], 'Підготуватись до практики', phrase)
  }
  const yesterday = facts.yesterday
  if (yesterday && (yesterday.win || yesterday.tasksDone > 0)) {
    const done = [
      yesterday.win ? fact(`Перемога: ${quoted(yesterday.win)}`) : null,
      yesterday.tasksDone > 0 ? fact(`Завдання: ${yesterday.tasksDone} з ${yesterday.tasksTotal}`) : null,
    ].filter(Boolean).join('\n')
    return compose(address('вчора є що записати в плюс'), [
      bold('Вчора'), done,
      ...(facts.nextStep ? [bold('Сьогодні'), fact(`Лишилось: ${shorten(facts.nextStep)}`)] : []),
      quote,
    ], 'Продовжити', phrase)
  }
  if (yesterday && facts.nextStep) {
    return compose(address('твій план збережено'), [
      bold('Сьогодні можна продовжити'), fact(shorten(facts.nextStep)), quote,
    ], 'Обрати крок на сьогодні', phrase)
  }
  const context = [
    facts.point ? fact(`Твоя точка: ${facts.point.title}`) : null,
    facts.goal ? fact(`Ціль: ${quoted(facts.goal)}`) : null,
  ].filter(Boolean).join('\n')
  return compose(address('продовжимо звідти, де зупинились'), [context || null, quote], 'Продовжити', phrase)
}

/** What the morning message turns into once the session is done: a line of the person's own diary. */
export function buildMorningRecord(focus: string | null): string {
  return [
    bold('Ранок записано'),
    ...(focus?.trim() ? [`Фокус: ${escapeTelegramHtml(`«${shorten(focus)}»`)}`] : []),
  ].join('\n\n')
}
