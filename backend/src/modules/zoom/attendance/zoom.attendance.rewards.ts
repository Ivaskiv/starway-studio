import { randomUUID } from 'node:crypto'
import { Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../../db/client.js'
import { applyRewardInTransaction, grantReward } from '../../gamification/service.js'
import { PRACTICE_RULES, awardKeys } from '../../gamification/gamification.rules.js'
import { isGroupPracticeRequest } from '../shared/zoom.session-selection.js'

const DEFAULT_TIMEZONE = 'Europe/Kyiv'

export type AttendanceActor = { userId: string; role?: string | null; expertId?: string | null }
export type AttendanceKind = 'group_practice' | 'individual' | null

export function classifySession(session: { type: string; requests: unknown }): AttendanceKind {
  if (session.type === 'GROUP' || isGroupPracticeRequest(session.requests)) return 'group_practice'
  if (session.type === 'INDIVIDUAL' || session.type === 'PRIVATE') return 'individual'
  return null
}

function safeTimezone(value: string | null | undefined): string {
  if (!value) return DEFAULT_TIMEZONE
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: value })
    return value
  } catch {
    return DEFAULT_TIMEZONE
  }
}

/** Calendar day (YYYY-MM-DD) of a moment in the user's local time zone. */
export function localDay(moment: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: safeTimezone(timeZone), year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment)
}

async function userDay(userId: string, moment: Date): Promise<string> {
  const preference = await prisma.notificationPreference.findUnique({ where: { userId }, select: { timezone: true } })
  return localDay(moment, safeTimezone(preference?.timezone))
}

/** Only an admin or the expert who owns the session may confirm or correct attendance. */
export function assertAttendanceManager(actor: AttendanceActor | undefined, session: { expertId: string | null }): void {
  const role = String(actor?.role ?? '').toUpperCase()
  if (role === 'ADMIN' || role === 'SUPERADMIN') return
  if (role === 'EXPERT' && actor?.expertId && actor.expertId === session.expertId) return
  throw new Error('FORBIDDEN')
}

/**
 * Points for a verified attendance. Idempotent: the key holds the local day and the session,
 * so a repeated event grants nothing, and at most two practices count per local day.
 */
export async function rewardVerifiedAttendance(sessionId: string, userId: string): Promise<'granted' | 'skipped'> {
  const attendee = await prisma.zoomSessionAttendee.findUnique({
    where: { sessionId_userId: { sessionId, userId } },
    include: { session: { select: { type: true, requests: true, scheduledAt: true } } },
  })
  if (!attendee?.attended) return 'skipped'
  const kind = classifySession(attendee.session)
  if (!kind) return 'skipped'

  const day = await userDay(userId, attendee.session.scheduledAt)
  if (kind === 'individual') {
    const result = await grantReward(userId, { xp: PRACTICE_RULES.individualPoints }, { awardKey: awardKeys.individual(day, sessionId) })
    return result.granted ? 'granted' : 'skipped'
  }
  const result = await grantReward(
    userId,
    { xp: PRACTICE_RULES.practicePoints },
    { awardKey: awardKeys.practice(day, sessionId), limit: { prefix: awardKeys.practiceDayPrefix(day), max: PRACTICE_RULES.practicesPerDay } },
  )
  return result.granted ? 'granted' : 'skipped'
}

export interface AttendanceCorrectionEntry {
  id: string
  userId: string
  from: boolean
  to: boolean
  note: string
  actorId: string
  at: string
}

export interface CorrectAttendanceInput {
  sessionId: string
  userId: string
  attended: boolean
  note: string
  actor: AttendanceActor
}

export interface CorrectAttendanceResult {
  changed: boolean
  entry: AttendanceCorrectionEntry | null
}

function readCorrections(report: unknown): AttendanceCorrectionEntry[] {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return []
  const list = (report as Record<string, unknown>).attendanceCorrections
  return Array.isArray(list) ? (list as AttendanceCorrectionEntry[]) : []
}

/**
 * Coach correction of a verified attendance, with a mandatory note.
 * The history is kept in the session report; the same target state again is a no-op.
 * Un-confirming a rewarded practice adds a reversing journal row (nothing is erased).
 */
export async function correctAttendance(input: CorrectAttendanceInput): Promise<CorrectAttendanceResult> {
  const note = input.note.trim()
  if (!note) throw new Error('NOTE_REQUIRED')

  const outcome = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "ZoomSession" WHERE id = ${input.sessionId} FOR UPDATE`
    const session = await tx.zoomSession.findUnique({
      where: { id: input.sessionId },
      select: { expertId: true, type: true, requests: true, scheduledAt: true, postSessionReport: true },
    })
    if (!session) throw new Error('SESSION_NOT_FOUND')
    assertAttendanceManager(input.actor, session)

    const attendee = await tx.zoomSessionAttendee.findUnique({ where: { sessionId_userId: { sessionId: input.sessionId, userId: input.userId } } })
    if (!attendee) throw new Error('ATTENDEE_NOT_FOUND')
    if (attendee.attended === input.attended) return { changed: false, entry: null, reverse: null as null | { day: string; kind: AttendanceKind } }

    const entry: AttendanceCorrectionEntry = {
      id: randomUUID(),
      userId: input.userId,
      from: attendee.attended,
      to: input.attended,
      note,
      actorId: input.actor.userId,
      at: new Date().toISOString(),
    }
    const report = session.postSessionReport && typeof session.postSessionReport === 'object' && !Array.isArray(session.postSessionReport)
      ? (session.postSessionReport as Record<string, unknown>)
      : {}
    await tx.zoomSession.update({
      where: { id: input.sessionId },
      data: { postSessionReport: { ...report, attendanceCorrections: [...readCorrections(report), entry] } as unknown as Prisma.InputJsonObject },
    })
    await tx.zoomSessionAttendee.update({ where: { id: attendee.id }, data: { attended: input.attended } })

    if (input.attended) return { changed: true, entry, reverse: null }
    const preference = await tx.notificationPreference.findUnique({ where: { userId: input.userId }, select: { timezone: true } })
    return { changed: true, entry, reverse: { day: localDay(session.scheduledAt, safeTimezone(preference?.timezone)), kind: classifySession(session) } }
  })

  if (!outcome.changed) return { changed: false, entry: null }
  if (input.attended) {
    await rewardVerifiedAttendance(input.sessionId, input.userId)
  } else if (outcome.reverse) {
    await reverseAttendanceReward(input.userId, input.sessionId, outcome.reverse.day, outcome.reverse.kind)
  }
  return { changed: true, entry: outcome.entry }
}

async function reverseAttendanceReward(userId: string, sessionId: string, day: string, kind: AttendanceKind): Promise<void> {
  if (kind === 'group_practice') {
    const original = await prisma.gamificationAward.findUnique({ where: { userId_awardKey: { userId, awardKey: awardKeys.practice(day, sessionId) } }, select: { xp: true } })
    if (!original || original.xp <= 0) return
    await prisma.$transaction(tx => applyRewardInTransaction(tx, userId, { xp: -original.xp }, { awardKey: awardKeys.practiceRevoke(day, sessionId) }))
  } else if (kind === 'individual') {
    await prisma.$transaction(tx => applyRewardInTransaction(tx, userId, { xp: 0 }, { awardKey: awardKeys.individualRevoke(day, sessionId) }))
  }
}
