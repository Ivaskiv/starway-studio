/**
 * Single source for the daily morning/evening reminder copy (coach voice, approved wording).
 * Used by the template catalog, the Telegram card and the scheduler handoff.
 */
export type DailyReminderSession = 'morning' | 'evening'

export interface DailyReminderCopy {
  title: string
  /** Plain-text body for in-app and push channels. */
  body: string
  /** One line for the Telegram card intro. */
  intro: string
}

const DAILY_REMINDER_COPY: Record<DailyReminderSession, (name: string) => DailyReminderCopy> = {
  morning: (name) => ({
    title: `Доброго ранку, ${name}`,
    body: 'Шість коротких питань задають напрямок дня.',
    intro: 'Шість коротких питань задають напрямок дня.',
  }),
  evening: (name) => ({
    title: 'Як минув день?',
    body: `${name}, одна хвилина на підсумок. Що було найціннішим сьогодні?`,
    intro: `${name}, одна хвилина на підсумок. Що було найціннішим сьогодні?`,
  }),
}

/** `name` falls back to a neutral greeting word so the title never reads "Доброго ранку, undefined". */
export function getDailyReminderCopy(session: DailyReminderSession, name?: string | null): DailyReminderCopy {
  return DAILY_REMINDER_COPY[session](name?.trim() || 'друже')
}

/** Confirmation after a session is saved in chat; the points line appears only when points were credited. */
export function getSessionSavedCopy(points: number): string[] {
  return ['<b>Записано</b>', ...(points > 0 ? [`Зараховано: +${points} балів`] : [])]
}

/** Bot reply when a day session is asked for in chat: the answers are written in the app, one tap away. */
export const DAILY_SESSION_OPEN_COPY: Record<DailyReminderSession, string> = {
  morning: 'Ранкові питання відкриються за кнопкою нижче.',
  evening: 'Вечірні питання відкриються за кнопкою нижче.',
}

/** Button labels of the daily reminders. */
export const DAILY_REMINDER_BUTTONS = {
  replyHere: 'Відповісти тут',
  openApp: 'У застосунку',
  startMorning: 'Почати ранок',
  answerEvening: 'Відповісти',
} as const
