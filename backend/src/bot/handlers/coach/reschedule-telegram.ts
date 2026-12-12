import { createHash } from 'node:crypto'
import type { Context, Telegraf } from 'telegraf'

import { prisma } from '../../../db/client.js'
import { replyWithTelegramMessage } from '../../../lib/telegram/messageFormatter.js'
import {
  cancelRescheduleConfirmation,
  confirmRescheduleConfirmation,
  createRescheduleConfirmation,
} from '../../../modules/zoom/booking/zoom.reschedule-confirmation.service.js'
import { getIndividualAvailabilityForScheduledAt } from '../../../modules/zoom/booking/zoom.availability.service.js'
import { resolveRequestedSessionType } from '../../../modules/zoom/shared/zoom.session-selection.js'
import { resolveTelegramRuntimeBotScope } from '../../../modules/telegram-mentor/runtime/botConfig.js'
import { resolveCoachCalendarUrlForUser } from './menu.js'
import { resolveCoachAccess, resolveCoachExpertScopeId, type CoachAccess } from '../coach-content/shared.js'

const KYIV_TIME_ZONE = 'Europe/Kyiv'
const CALLBACK_PREFIX = 'cr:'
const WEEKDAYS: Record<string, number> = {
  понеділка: 1, понеділок: 1,
  вівторка: 2, вівторок: 2,
  середи: 3, середа: 3, середу: 3,
  четверга: 4, четвер: 4,
  пʼятниці: 5, "п'ятниці": 5, 'п’ятниці': 5, пʼятниця: 5, "п'ятниця": 5, 'п’ятниця': 5,
  суботи: 6, субота: 6,
  неділі: 0, неділя: 0,
}

type SessionType = 'GROUP' | 'INDIVIDUAL' | 'UNKNOWN'
type TimeConstraint = { weekday: number; time: string | null }
export type CoachZoomRescheduleIntent = {
  action: 'RESCHEDULE_ZOOM_SESSION'
  sessionType: SessionType
  source: TimeConstraint
  target: TimeConstraint
  notifyParticipants: boolean
}

type RescheduleSession = {
  id: string
  expertId: string | null
  type: string
  topic: string
  status: string
  scheduledAt: Date
  requests: unknown
  postSessionReport: unknown
  attendees: Array<{ userId: string }>
  commerceRequests: Array<{ status: string }>
}

function isTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/u.test(value)) return false
  return true
}

function validateTimeConstraint(value: unknown): TimeConstraint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  if (!Number.isInteger(candidate.weekday) || Number(candidate.weekday) < 0 || Number(candidate.weekday) > 6) return null
  if (candidate.time !== null && !isTime(candidate.time)) return null
  return { weekday: Number(candidate.weekday), time: candidate.time as string | null }
}

/**
 * Boundary validator for the (currently deterministic) coach-language adapter.
 * It accepts only the typed intent contract and deliberately discards unknown
 * model fields: the adapter has no persistence, Telegram, or tool capability.
 */
export function validateCoachZoomRescheduleIntent(value: unknown): CoachZoomRescheduleIntent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const candidate = value as Record<string, unknown>
  if (candidate.action !== 'RESCHEDULE_ZOOM_SESSION') return null
  if (candidate.sessionType !== 'GROUP' && candidate.sessionType !== 'INDIVIDUAL' && candidate.sessionType !== 'UNKNOWN') return null
  const source = validateTimeConstraint(candidate.source)
  const target = validateTimeConstraint(candidate.target)
  if (!source || !target || typeof candidate.notifyParticipants !== 'boolean') return null
  return {
    action: 'RESCHEDULE_ZOOM_SESSION',
    sessionType: candidate.sessionType,
    source,
    target,
    notifyParticipants: candidate.notifyParticipants,
  }
}

function extractIntent(text: string): unknown {
  const normalized = text.trim().toLocaleLowerCase('uk-UA').replace(/\s+/gu, ' ')
  const match = normalized.match(/перенеси\s+(?:(групову|індивідуальну)\s+(?:практику|сесію)\s+)?з\s+([а-яіїє'ʼ’]+)(?:\s+о\s+(\d{1,2}:\d{2}))?\s+на\s+([а-яіїє'ʼ’]+)(?:\s+о\s+(\d{1,2}:\d{2}))?/iu)
  if (!match) return null
  const [, typeWord, sourceWord, sourceTime, targetWord, targetTime] = match
  const sourceWeekday = WEEKDAYS[sourceWord.toLocaleLowerCase('uk-UA')]
  const targetWeekday = WEEKDAYS[targetWord.toLocaleLowerCase('uk-UA')]
  const normalizeTime = (value: string | undefined) => value && /^\d{1,2}:\d{2}$/u.test(value)
    ? `${value.padStart(5, '0')}`
    : null
  if (sourceWeekday === undefined || targetWeekday === undefined || !targetTime) return null
  return {
    action: 'RESCHEDULE_ZOOM_SESSION',
    sessionType: typeWord === 'групову' ? 'GROUP' : typeWord === 'індивідуальну' ? 'INDIVIDUAL' : 'UNKNOWN',
    source: { weekday: sourceWeekday, time: normalizeTime(sourceTime) },
    target: { weekday: targetWeekday, time: normalizeTime(targetTime) },
    notifyParticipants: /повідом\S*\s+учасник/iu.test(normalized),
  }
}

export function parseCoachZoomRescheduleIntent(value: unknown): CoachZoomRescheduleIntent | null {
  return validateCoachZoomRescheduleIntent(typeof value === 'string' ? extractIntent(value) : value)
}

export function buildCoachRescheduleCallbackData(action: 'confirm' | 'cancel', token: string): string {
  const callbackData = `${CALLBACK_PREFIX}${action === 'confirm' ? 'c' : 'x'}:${token}`
  if (!/^[A-Za-z0-9_-]{43}$/u.test(token) || Buffer.byteLength(callbackData, 'utf8') > 64) {
    throw new Error('RESCHEDULE_CALLBACK_INVALID')
  }
  return callbackData
}

function parseCallbackData(value: string): { action: 'confirm' | 'cancel'; token: string } | null {
  const match = value.match(/^cr:([cx]):([A-Za-z0-9_-]{43})$/u)
  return match ? { action: match[1] === 'c' ? 'confirm' : 'cancel', token: match[2] } : null
}

export function buildCoachRescheduleActorScopeHash(coach: CoachAccess): string {
  return createHash('sha256')
    .update(`coach:${coach.id}:expert:${resolveCoachExpertScopeId(coach)}`)
    .digest('hex')
}

export function resolveCoachRescheduleBotScope(): string {
  return resolveTelegramRuntimeBotScope('COACH')
}

function kyivParts(value: Date): { year: number; month: number; day: number; weekday: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: KYIV_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(value)
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  const weekdayName = parts.find((part) => part.type === 'weekday')?.value
  const weekday = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 } as Record<string, number>)[weekdayName ?? '']
  return { year: read('year'), month: read('month'), day: read('day'), weekday, hour: read('hour'), minute: read('minute') }
}

function kyivLocalToUtc(parts: { year: number; month: number; day: number; hour: number; minute: number }): Date | null {
  const localEpoch = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  let candidate = new Date(localEpoch)
  for (let iteration = 0; iteration < 2; iteration += 1) {
    const actual = kyivParts(candidate)
    const actualEpoch = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute)
    candidate = new Date(candidate.getTime() + (localEpoch - actualEpoch))
  }
  const resolved = kyivParts(candidate)
  return resolved.year === parts.year && resolved.month === parts.month && resolved.day === parts.day
    && resolved.hour === parts.hour && resolved.minute === parts.minute ? candidate : null
}

function formatKyivDateTime(value: Date): string {
  return value.toLocaleString('uk-UA', {
    timeZone: KYIV_TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

function isSupportedSession(session: RescheduleSession, intent: CoachZoomRescheduleIntent): boolean {
  const individual = session.type === 'INDIVIDUAL' || session.type === 'PRIVATE'
  if (intent.sessionType === 'GROUP' && session.type !== 'GROUP') return false
  if (intent.sessionType === 'INDIVIDUAL' && !individual) return false
  if (session.type === 'GROUP' && resolveRequestedSessionType(session.requests) !== 'group_practice') return false
  return session.type === 'GROUP' || individual
}

function matchesSource(session: RescheduleSession, source: TimeConstraint): boolean {
  const parts = kyivParts(session.scheduledAt)
  return parts.weekday === source.weekday && (!source.time || source.time === `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`)
}

async function resolveSession(input: { expertId: string; intent: CoachZoomRescheduleIntent; now: Date }) {
  const sessions = await prisma.zoomSession.findMany({
    where: {
      expertId: input.expertId,
      status: 'SCHEDULED',
      scheduledAt: { gt: input.now },
      type: { in: ['GROUP', 'INDIVIDUAL', 'PRIVATE'] },
    },
    select: {
      id: true, expertId: true, type: true, topic: true, status: true, scheduledAt: true, requests: true, postSessionReport: true,
      attendees: { select: { userId: true } },
      commerceRequests: { select: { status: true } },
    },
    orderBy: { scheduledAt: 'asc' },
  }) as RescheduleSession[]
  return sessions.filter((session) => isSupportedSession(session, input.intent)
    && matchesSource(session, input.intent.source)
    && session.commerceRequests.every((request) => request.status === 'PAID'))
}

function resolveTarget(source: Date, target: TimeConstraint): Date | null {
  const current = kyivParts(source)
  // Relative weekday wording never rolls to a different week: only the next Kyiv calendar day is valid.
  const nextDay = new Date(Date.UTC(current.year, current.month - 1, current.day + 1))
  if (nextDay.getUTCDay() !== target.weekday) return null
  const [hour, minute] = (target.time ?? '').split(':').map(Number)
  return Number.isInteger(hour) && Number.isInteger(minute)
    ? kyivLocalToUtc({ year: nextDay.getUTCFullYear(), month: nextDay.getUTCMonth() + 1, day: nextDay.getUTCDate(), hour, minute })
    : null
}

function calendarButton(url: string) {
  return { reply_markup: { inline_keyboard: [[{ text: 'ВІДКРИТИ КАЛЕНДАР', web_app: { url } }]] } }
}

function confirmationText(session: RescheduleSession, target: Date, attendeeCount: number): string {
  const isFreeIndividual = (session.type === 'INDIVIDUAL' || session.type === 'PRIVATE') && attendeeCount === 0
  return [
    'ПІДТВЕРДЖЕННЯ ПЕРЕНЕСЕННЯ', '', session.topic,
    session.type === 'GROUP' ? 'Групова практика' : 'Індивідуальна сесія', '',
    `Було: ${formatKyivDateTime(session.scheduledAt)}`,
    `Новий час: ${formatKyivDateTime(target)}`,
    'Час за Києвом', '',
    `Учасників: ${attendeeCount}`,
    ...(isFreeIndividual ? [] : ['Записи та питання буде збережено.']),
  ].join('\n')
}

function candidatesText(sessions: RescheduleSession[]): string {
  return ['Знайдено кілька сесій. Уточніть дату або час:', ...sessions.slice(0, 3).map((session) => `• ${session.topic} — ${formatKyivDateTime(session.scheduledAt)}`)].join('\n')
}

async function sendTargetConflict(ctx: Context, session: RescheduleSession, target: Date, calendarUrl: string): Promise<void> {
  const alternatives = (session.type === 'INDIVIDUAL' || session.type === 'PRIVATE')
    ? (await getIndividualAvailabilityForScheduledAt({ expertId: session.expertId!, scheduledAt: target, excludeSessionId: session.id })).alternatives.slice(0, 3)
    : []
  const lines = ['Цей час недоступний. Час сесії не змінено.', ...alternatives.map((item) => `• ${formatKyivDateTime(new Date(item.scheduledAt))}`)]
  await replyWithTelegramMessage(ctx, lines.join('\n'), calendarButton(calendarUrl))
}

export async function handleCoachZoomRescheduleMessage(ctx: Context): Promise<boolean> {
  const text = ctx.message && 'text' in ctx.message ? String(ctx.message.text ?? '') : ''
  const intent = parseCoachZoomRescheduleIntent(text)
  const coach = await resolveCoachAccess(ctx)
  if (!coach) return true
  if (!intent) {
    const calendarUrl = await resolveCoachCalendarUrlForUser(coach.id)
    await replyWithTelegramMessage(ctx, 'Не вдалося визначити новий час. Відкрийте календар і оберіть практику та час перенесення.', calendarButton(calendarUrl))
    return true
  }
  const expertId = resolveCoachExpertScopeId(coach)
  const now = new Date()
  const calendarUrl = await resolveCoachCalendarUrlForUser(coach.id)
  const sessions = await resolveSession({ expertId, intent, now })
  if (sessions.length === 0) {
    await replyWithTelegramMessage(ctx, 'Сесію не знайдено. Відкрийте календар і уточніть дату або час.', calendarButton(calendarUrl))
    return true
  }
  if (sessions.length > 1) {
    await replyWithTelegramMessage(ctx, candidatesText(sessions), calendarButton(calendarUrl))
    return true
  }
  const session = sessions[0]
  const target = resolveTarget(session.scheduledAt, intent.target)
  if (!target || target <= now || target.getTime() === session.scheduledAt.getTime()) {
    await replyWithTelegramMessage(ctx, 'Новий час недоступний. Відкрийте календар і виберіть інший час.', calendarButton(calendarUrl))
    return true
  }
  try {
    const confirmation = await createRescheduleConfirmation({
      sessionId: session.id,
      expertId,
      actorScopeHash: buildCoachRescheduleActorScopeHash(coach),
      botScope: resolveCoachRescheduleBotScope(),
      proposedScheduledAt: target,
      now,
    })
    if (confirmation.oldScheduledAt.getTime() !== session.scheduledAt.getTime()
      || confirmation.proposedScheduledAt.getTime() !== target.getTime()) {
      await cancelRescheduleConfirmation({
        token: confirmation.token,
        actorScopeHash: buildCoachRescheduleActorScopeHash(coach),
        botScope: resolveCoachRescheduleBotScope(),
      })
      await replyWithTelegramMessage(ctx, 'Сесію змінено. Відкрийте календар і повторіть дію.', calendarButton(calendarUrl))
      return true
    }
    await replyWithTelegramMessage(ctx, confirmationText(session, target, confirmation.attendeeCount), {
      reply_markup: { inline_keyboard: [
        [{ text: 'ПІДТВЕРДИТИ', callback_data: buildCoachRescheduleCallbackData('confirm', confirmation.token) }],
        [{ text: 'СКАСУВАТИ', callback_data: buildCoachRescheduleCallbackData('cancel', confirmation.token) }],
        [{ text: 'ВІДКРИТИ КАЛЕНДАР', web_app: { url: calendarUrl } }],
      ] },
    })
  } catch (error) {
    const code = error instanceof Error ? error.message : ''
    if (code === 'RESCHEDULE_TARGET_UNAVAILABLE') {
      await sendTargetConflict(ctx, session, target, calendarUrl)
    } else if (code === 'RESCHEDULE_SESSION_IMMUTABLE' || code === 'RESCHEDULE_COMMERCE_LOCKED') {
      await replyWithTelegramMessage(ctx, 'Сесію не можна перенести. Відкрийте календар.', calendarButton(calendarUrl))
    } else {
      await replyWithTelegramMessage(ctx, 'Не вдалося створити підтвердження. Відкрийте календар і повторіть дію.', calendarButton(calendarUrl))
    }
  }
  return true
}

async function terminalCallback(ctx: Context, text: string): Promise<void> {
  await ctx.editMessageText(text, { reply_markup: { inline_keyboard: [] } }).catch(() => undefined)
}

function terminalText(error: unknown): string {
  const code = error instanceof Error ? error.message : ''
  if (code === 'RESCHEDULE_CONFIRMATION_EXPIRED') return 'Час підтвердження минув. Створіть новий запит.'
  if (code === 'RESCHEDULE_STALE_CONFIRMATION') return 'Дані сесії змінилися. Відкрийте календар і повторіть дію.'
  if (code === 'RESCHEDULE_ALREADY_PROCESSED') return 'Перенесення вже підтверджено.'
  if (code === 'RESCHEDULE_CONFIRMATION_CANCELLED') return 'Перенесення вже скасовано.'
  if (code === 'RESCHEDULE_SESSION_IMMUTABLE') return 'Сесію не можна перенести. Відкрийте календар.'
  if (code === 'RESCHEDULE_TARGET_UNAVAILABLE') return 'Час змінився. Відкрийте календар і виберіть інший час.'
  return 'Не вдалося виконати дію. Відкрийте календар і повторіть її.'
}

async function successCallbackText(sessionId: string): Promise<string> {
  const session = await prisma.zoomSession.findUnique({ where: { id: sessionId }, select: { topic: true, scheduledAt: true, type: true, attendees: { select: { userId: true } } } })
  if (!session) return 'Сесію перенесено.'
  const freeIndividual = (session.type === 'INDIVIDUAL' || session.type === 'PRIVATE') && session.attendees.length === 0
  if (freeIndividual) return ['СЛОТ ПЕРЕНЕСЕНО', '', session.topic, `Новий час: ${formatKyivDateTime(session.scheduledAt)}`, 'Час за Києвом', '', 'Сповіщення заплановано: 0/0.'].join('\n')
  const count = new Set(session.attendees.map((attendee) => attendee.userId)).size
  return ['СЕСІЮ ПЕРЕНЕСЕНО', '', session.topic, `Новий час: ${formatKyivDateTime(session.scheduledAt)}`, 'Час за Києвом', '', 'Записи та питання збережено.', `Сповіщення заплановано: ${count}/${count}.`].join('\n')
}

export async function handleCoachZoomRescheduleCallback(ctx: Context): Promise<boolean> {
  const raw = ctx.callbackQuery && 'data' in ctx.callbackQuery ? String(ctx.callbackQuery.data ?? '') : ''
  const parsed = parseCallbackData(raw)
  if (!parsed) return false
  const coach = await resolveCoachAccess(ctx)
  if (!coach) {
    await ctx.answerCbQuery('Доступ заборонено').catch(() => undefined)
    return true
  }
  const scope = { actorScopeHash: buildCoachRescheduleActorScopeHash(coach), botScope: resolveCoachRescheduleBotScope() }
  try {
    if (parsed.action === 'cancel') {
      await cancelRescheduleConfirmation({ token: parsed.token, ...scope })
      await ctx.answerCbQuery('Перенесення скасовано').catch(() => undefined)
      await terminalCallback(ctx, 'ПЕРЕНЕСЕННЯ СКАСОВАНО\n\nЧас сесії не змінено.')
      return true
    }
    const result = await confirmRescheduleConfirmation({ token: parsed.token, ...scope })
    await ctx.answerCbQuery('Сесію перенесено').catch(() => undefined)
    await terminalCallback(ctx, await successCallbackText(result.sessionId))
  } catch (error) {
    await ctx.answerCbQuery().catch(() => undefined)
    await terminalCallback(ctx, terminalText(error))
  }
  return true
}

export function registerCoachZoomRescheduleTelegramHandlers(telegramBot: Telegraf): void {
  telegramBot.hears(/перенеси/iu, async (ctx) => { await handleCoachZoomRescheduleMessage(ctx) })
  telegramBot.action(/^cr:[cx]:/u, async (ctx) => { await handleCoachZoomRescheduleCallback(ctx) })
}
