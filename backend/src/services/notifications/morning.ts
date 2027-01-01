import { NotificationChannel, NotificationStatus, NotificationType, type Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import {
  buildMorningMessage,
  buildMorningRecord,
  type MorningMessage,
  type MorningPoint,
  type MorningRhythmMode,
} from '../../lib/notifications/morningMessage.content.js'
import {
  getAnswerRecord,
  getContentRecord,
  getJournalDayAnchor,
  getPreviousJournalDayAnchor,
  getSessionMeta,
} from '../../modules/daily-cycle/helpers.js'
import { AB_TEST_RESULTS } from '../../products/ab-system/content/abTest.results.js'
import { readTelegramMessageIds } from './domain/reminderReplacement.js'

const DAY_MS = 86_400_000
/** Mornings without any answer before the person is asked once about a comfortable rhythm. */
const SILENT_MORNINGS = 3
const WEEKLY_DAYS = 7
const KYIV = 'Europe/Kyiv'

type Rhythm = { mode: MorningRhythmMode | 'asked'; changedOn: string }

const rhythmId = (userId: string) => `morning-rhythm:${userId}`
const dayKey = (anchor: Date) => anchor.toISOString().slice(0, 10)
const kyivClock = (value: Date) => value.toLocaleTimeString('uk-UA', { timeZone: KYIV, hour: '2-digit', minute: '2-digit' })

async function readRhythm(userId: string): Promise<Rhythm | null> {
  const event = await prisma.event.findUnique({ where: { id: rhythmId(userId) }, select: { payload: true } })
  const payload = event?.payload as Partial<Rhythm> | undefined
  return payload?.mode && payload.changedOn ? { mode: payload.mode, changedOn: payload.changedOn } : null
}

export async function saveMorningRhythm(userId: string, mode: Rhythm['mode'], now = new Date()): Promise<void> {
  const payload = { mode, changedOn: dayKey(getJournalDayAnchor(now)) }
  await prisma.event.upsert({
    where: { id: rhythmId(userId) },
    create: { id: rhythmId(userId), userId, type: 'MORNING_RHYTHM', source: 'telegram', payload },
    update: { payload },
  })
}

function isTouched(content: unknown): boolean {
  const record = getContentRecord(content)
  return Object.keys(getAnswerRecord(record, 'morning')).length > 0
    || Object.keys(getAnswerRecord(record, 'evening')).length > 0
}

/** Pure rule: what to do this morning for a person with this history. */
export function decideMorning(input: {
  today: Date
  rhythm: Rhythm | null
  activeRecently: boolean
  recentMornings: Date[]
}): 'send' | 'ask' | 'skip' {
  const { today, rhythm } = input
  const daysSince = (date: Date) => Math.round((today.getTime() - getJournalDayAnchor(date).getTime()) / DAY_MS)
  const sinceChange = rhythm ? daysSince(new Date(`${rhythm.changedOn}T12:00:00.000Z`)) : null

  if (rhythm?.mode === 'pause' && sinceChange !== null && sinceChange < WEEKLY_DAYS) return 'skip'
  if (rhythm?.mode === 'weekdays' && [0, 6].includes(today.getUTCDay())) return 'skip'
  if (input.activeRecently) return 'send'
  if (rhythm?.mode === 'asked') {
    return input.recentMornings.some(date => daysSince(date) < WEEKLY_DAYS) ? 'skip' : 'send'
  }
  // An explicit choice is respected: the question is not repeated.
  if (rhythm) return 'send'
  const silentDays = new Set(input.recentMornings.map(daysSince).filter(days => days >= 1 && days <= SILENT_MORNINGS))
  return silentDays.size >= SILENT_MORNINGS ? 'ask' : 'send'
}

/** Returns false when this morning must stay quiet. A failed lookup never silences the reminder. */
export async function prepareMorningDelivery(userId: string, scheduledAt: Date): Promise<boolean> {
  try {
    const today = getJournalDayAnchor(scheduledAt)
    const [rhythm, entries, sent] = await Promise.all([
      readRhythm(userId),
      prisma.dailyEntry.findMany({
        where: { userId, date: { gte: new Date(today.getTime() - SILENT_MORNINGS * DAY_MS), lte: today } },
        select: { content: true },
      }),
      prisma.notification.findMany({
        where: {
          userId, channel: NotificationChannel.TELEGRAM, type: NotificationType.DAILY_MORNING,
          status: NotificationStatus.SENT, createdAt: { gte: new Date(today.getTime() - (WEEKLY_DAYS + 1) * DAY_MS) },
        },
        select: { createdAt: true },
      }),
    ])
    const decision = decideMorning({
      today, rhythm,
      activeRecently: entries.some(entry => isTouched(entry.content)),
      recentMornings: sent.map(item => item.createdAt),
    })
    if (decision === 'ask') await saveMorningRhythm(userId, 'asked', scheduledAt)
    return decision !== 'skip'
  } catch (error) {
    console.warn('[notifications] morning rhythm is unavailable, sending as usual', {
      userId, reason: error instanceof Error ? error.name : 'unknown_error',
    })
    return true
  }
}

/** Collects only what is already stored. A missing fact removes its line; null means "use the plain greeting". */
export async function loadMorningMessage(userId: string, name: string | null, now = new Date()): Promise<MorningMessage | null> {
  try {
    const today = getJournalDayAnchor(now)
    const previous = getPreviousJournalDayAnchor(today)
    const startOf = (anchor: Date) => new Date(anchor.getTime() - DAY_MS / 2)
    const [user, rhythm, earlierMorning, yesterday, tasks, openTask, goal, attendee] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { testResultType: true } }),
      readRhythm(userId),
      prisma.notification.findFirst({
        where: {
          userId, channel: NotificationChannel.TELEGRAM, type: NotificationType.DAILY_MORNING,
          status: NotificationStatus.SENT, createdAt: { lt: startOf(today) },
        },
        select: { id: true },
      }),
      prisma.dailyEntry.findUnique({ where: { userId_date: { userId, date: previous } }, select: { content: true } }),
      prisma.microTask.findMany({
        where: { userId, createdAt: { gte: startOf(previous), lt: startOf(today) } },
        select: { isCompleted: true },
      }),
      prisma.microTask.findFirst({
        where: {
          userId, isCompleted: false,
          // Yesterday's unfinished task is already 'expired' by the morning.
          OR: [{ status: 'active' }, { status: 'expired', createdAt: { gte: startOf(previous) } }],
        },
        orderBy: { createdAt: 'desc' },
        select: { title: true },
      }),
      prisma.strategyGoal.findFirst({
        where: { map: { userId }, status: 'active', archivedAt: null },
        orderBy: [{ isMain: 'desc' }, { priority: 'desc' }],
        select: { title: true },
      }),
      prisma.zoomSessionAttendee.findFirst({
        where: {
          userId,
          session: { type: 'GROUP', status: 'SCHEDULED', scheduledAt: { gte: now, lt: new Date(startOf(today).getTime() + DAY_MS) } },
        },
        orderBy: { session: { scheduledAt: 'asc' } },
        select: { goalText: true, session: { select: { scheduledAt: true } } },
      }),
    ])
    const content = getContentRecord(yesterday?.content)
    const evening = getSessionMeta(content, 'evening').completedAt
      ? getAnswerRecord(content, 'evening')
      : null
    const resultKey = user?.testResultType?.trim().toLowerCase()
    const result = Object.entries(AB_TEST_RESULTS).find(([key]) => key === resultKey)
    const asked = rhythm?.mode === 'asked' && rhythm.changedOn === dayKey(today)

    return buildMorningMessage({
      name,
      day: dayKey(today),
      isFirst: !earlierMorning && !isTouched(content),
      askRhythm: asked,
      practice: attendee
        ? { time: kyivClock(attendee.session.scheduledAt), question: attendee.goalText?.trim() || null }
        : null,
      yesterday: isTouched(content) || tasks.some(task => task.isCompleted)
        ? {
            win: evening?.win?.trim() || null,
            tasksDone: tasks.filter(task => task.isCompleted).length,
            tasksTotal: tasks.length,
          }
        : null,
      nextStep: openTask?.title.trim() || null,
      point: result ? { key: result[0] as MorningPoint, title: result[1].title } : null,
      goal: goal?.title.trim() || null,
    })
  } catch (error) {
    console.warn('[notifications] morning context is unavailable, using the plain greeting', {
      userId, reason: error instanceof Error ? error.name : 'unknown_error',
    })
    return null
  }
}

/** Turns the delivered morning message into a diary line. Never throws: the answers are already saved. */
export async function recordMorningInChat(userId: string, date: Date, intention: string | null): Promise<void> {
  try {
    const dayStart = new Date(date.getTime() - DAY_MS / 2)
    const [notification, user, task] = await Promise.all([
      prisma.notification.findFirst({
        where: {
          userId, channel: NotificationChannel.TELEGRAM, type: NotificationType.DAILY_MORNING,
          status: NotificationStatus.SENT,
          data: { path: ['dailyDeliveryKey'], equals: `DAILY_MORNING_DUE:${dayKey(date)}` },
        },
        select: { id: true, data: true },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { telegramChatId: true, telegramUserId: true, telegramLinks: { select: { chatId: true }, take: 1 } },
      }),
      prisma.microTask.findFirst({
        where: { userId, createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) } },
        orderBy: { createdAt: 'asc' },
        select: { title: true },
      }),
    ])
    const messageId = Number(readTelegramMessageIds(notification?.data)[0])
    const chatId = user?.telegramLinks[0]?.chatId ?? user?.telegramChatId ?? user?.telegramUserId
    if (!notification || !messageId || !chatId) return

    // Marked first, so the evening reminder never deletes a diary line.
    await prisma.notification.update({
      where: { id: notification.id },
      data: { data: { ...(notification.data as Prisma.JsonObject), telegramRecordedAt: new Date().toISOString() } },
    })
    const { bot } = await import('../../lib/telegram.js')
    await bot.telegram.editMessageText(chatId, messageId, undefined, buildMorningRecord(task?.title ?? intention), {
      parse_mode: 'HTML', reply_markup: { inline_keyboard: [] },
    })
  } catch (error) {
    console.warn('[notifications] morning message was not turned into a diary line', {
      userId, reason: error instanceof Error ? error.name : 'unknown_error',
    })
  }
}
