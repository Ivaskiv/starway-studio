import { Prisma, ZoomStatus } from '@starway/db/prisma-client'
import { prisma } from '../../../db/client.js'
import { activateAbsystemTrialAfterFirstZoom } from '../../access/service.js'
import type { ZoomAttendeeWithUser, ZoomSession, ZoomSessionAttendee } from '../types.js'
import { isGroupPracticeRequest } from '../shared/zoom.session-selection.js'
import { assertAttendanceManager, rewardVerifiedAttendance, type AttendanceActor } from './zoom.attendance.rewards.js'

export type ZoomCompletionSource = 'manual' | 'zoom'

export type CompleteZoomSessionInput = {
  sessionId: string
  actor?: {
    userId: string
    role?: string | null
    expertId?: string | null
  }
  source: ZoomCompletionSource
  actualParticipantUserIds?: string[]
  attendeeCount?: number
  topic?: string | null
  summary?: string | null
  recordingRef?: string | null
  startedAt?: Date | string | null
  endedAt?: Date | string | null
  completedAt?: Date | string | null
  reportPatch?: Record<string, unknown>
}

type CompletionTx = Pick<
  Prisma.TransactionClient,
  'zoomSession' | 'zoomSessionAttendee'
>

function normalizeString(value: unknown): string | null {
  const normalized = String(value ?? '').trim()
  return normalized.length > 0 ? normalized : null
}

function normalizeDateIso(value: Date | string | null | undefined): string | null {
  if (!value) return null

  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function normalizeUserIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  return [...new Set(
    value
      .map((item) => String(item ?? '').trim())
      .filter(Boolean),
  )]
}

function readReport(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
}

function assertManualCompletionAuthorized(input: CompleteZoomSessionInput, session: { expertId: string | null }) {
  if (input.source !== 'manual') return

  const role = String(input.actor?.role ?? '').toUpperCase()
  if (role === 'ADMIN' || role === 'SUPERADMIN') return
  if (role === 'EXPERT' && input.actor?.expertId && input.actor.expertId === session.expertId) return

  throw new Error('FORBIDDEN')
}

async function persistActualAttendance(args: {
  tx: CompletionTx
  sessionId: string
  actualParticipantUserIds: string[]
  completedAt: Date
}): Promise<number | null> {
  if (args.actualParticipantUserIds.length === 0) return null

  await args.tx.zoomSessionAttendee.updateMany({
    where: { sessionId: args.sessionId },
    data: { attended: false },
  })

  const attended = await args.tx.zoomSessionAttendee.updateMany({
    where: {
      sessionId: args.sessionId,
      userId: { in: args.actualParticipantUserIds },
    },
    data: { attended: true },
  })

  for (const userId of args.actualParticipantUserIds) {
    await activateAbsystemTrialAfterFirstZoom({
      userId,
      attendedAt: args.completedAt,
      tx: args.tx as Prisma.TransactionClient,
    })
  }

  return attended.count
}

async function rewardAttendees(sessionId: string, userIds: string[]): Promise<void> {
  for (const userId of userIds) {
    try {
      await rewardVerifiedAttendance(sessionId, userId)
    } catch (error) {
      // The attendance itself is already saved; a failed reward is retried by the next confirmation.
      console.error('[zoom] attendance reward failed', error)
    }
  }
}

export async function markAttended(
  attendeeId: string,
  attendedAt = new Date(),
  actor?: AttendanceActor,
): Promise<ZoomSessionAttendee> {
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.zoomSessionAttendee.findUnique({
      where: { id: attendeeId },
      include: { session: { select: { expertId: true } } },
    })

    if (!current) {
      throw new Error('ATTENDEE_NOT_FOUND')
    }

    if (actor) assertAttendanceManager(actor, current.session)

    if (current.attended) {
      return current
    }

    const attendee = await tx.zoomSessionAttendee.update({
      where: { id: attendeeId },
      data: { attended: true },
    })

    await activateAbsystemTrialAfterFirstZoom({
      userId: attendee.userId,
      attendedAt,
      tx,
    })

    return attendee
  })
  await rewardAttendees(result.sessionId, [result.userId])
  return result
}

/**
 * A participant-owned historical checkpoint. It deliberately never writes the
 * coach/Zoom-verified `attended` field and has no entitlement or reward side
 * effects.
 */
export async function saveSelfReportedAttendance(input: {
  userId: string
  sessionId: string
  attended: boolean
}) {
  return prisma.$transaction(async (tx) => {
    const attendee = await tx.zoomSessionAttendee.findUnique({
      where: { sessionId_userId: { sessionId: input.sessionId, userId: input.userId } },
      include: { session: { select: { scheduledAt: true, status: true, type: true, requests: true } } },
    })
    if (!attendee) throw new Error('ATTENDANCE_CHECKPOINT_FORBIDDEN')

    const session = attendee.session
    const eligibleGroupPractice = session.type === 'GROUP' || isGroupPracticeRequest(session.requests)
    if (!eligibleGroupPractice || session.status !== ZoomStatus.COMPLETED || session.scheduledAt >= new Date()) {
      throw new Error('ATTENDANCE_CHECKPOINT_INELIGIBLE')
    }

    if (attendee.selfReportedAttended === input.attended) {
      return { attendee, idempotent: true }
    }

    const updated = await tx.zoomSessionAttendee.update({
      where: { id: attendee.id },
      data: { selfReportedAttended: input.attended, selfReportedAt: new Date() },
    })
    return { attendee: updated, idempotent: false }
  })
}

export async function completeZoomSession(input: CompleteZoomSessionInput): Promise<ZoomSession> {
  const completed = await prisma.$transaction(async (tx) => {
    // Serialize concurrent confirmations before checking completion state.
    await tx.$queryRaw`SELECT id FROM "ZoomSession" WHERE id = ${input.sessionId} FOR UPDATE`
    const session = await tx.zoomSession.findUnique({
      where: { id: input.sessionId },
      include: {
        attendees: {
          select: { userId: true, attended: true },
        },
      },
    })

    if (!session) {
      throw new Error('SESSION_NOT_FOUND')
    }

    if (session.status === ZoomStatus.CANCELLED) {
      throw new Error('SESSION_CANCELLED')
    }

    assertManualCompletionAuthorized(input, session)

    if (input.source === 'manual' && session.status === ZoomStatus.COMPLETED) {
      return session
    }

    const completedAt = new Date(normalizeDateIso(input.completedAt) ?? Date.now())
    const actualParticipantUserIds = normalizeUserIds(input.actualParticipantUserIds)
    const persistedAttendeeCount = await persistActualAttendance({
      tx,
      sessionId: input.sessionId,
      actualParticipantUserIds,
      completedAt,
    })
    const attendeeCount = typeof input.attendeeCount === 'number' && Number.isFinite(input.attendeeCount)
      ? Math.max(0, Math.floor(input.attendeeCount))
      : persistedAttendeeCount

    const existingReport = readReport(session.postSessionReport)
    const recordingRef = normalizeString(input.recordingRef)
    const nextReport: Record<string, unknown> = {
      ...existingReport,
      ...readReport(input.reportPatch),
      source: input.source,
      completedAt: completedAt.toISOString(),
      ...(attendeeCount === null ? {} : { actualAttendeeCount: attendeeCount }),
      ...(Array.isArray(input.actualParticipantUserIds) ? { actualParticipantUserIds } : {}),
      actualStartedAt: normalizeDateIso(input.startedAt) ?? existingReport.actualStartedAt ?? null,
      actualEndedAt: normalizeDateIso(input.endedAt) ?? existingReport.actualEndedAt ?? null,
      recordingAvailable: Boolean(recordingRef || existingReport.audioUrl || existingReport.audioFileId || existingReport.recordingAvailable === true),
    }

    const topic = normalizeString(input.topic)
    if (topic) nextReport.topic = topic

    const summary = normalizeString(input.summary)
    if (summary) nextReport.summary = summary

    if (recordingRef) {
      nextReport.audioUrl = recordingRef
    }

    return tx.zoomSession.update({
      where: { id: input.sessionId },
      data: {
        status: ZoomStatus.COMPLETED,
        postSessionReport: nextReport as Prisma.InputJsonObject,
      },
    })
  })
  await rewardAttendees(input.sessionId, normalizeUserIds(input.actualParticipantUserIds))
  return completed
}

export async function savePostSessionReport(
  sessionId: string,
  report: Prisma.InputJsonValue
): Promise<ZoomSession> {
  const reportObject = readReport(report)

  return completeZoomSession({
    sessionId,
    source: 'manual',
    actor: {
      userId: 'legacy-report-owner',
      role: 'SUPERADMIN',
      expertId: null,
    },
    attendeeCount: typeof reportObject.actualAttendeeCount === 'number'
      ? reportObject.actualAttendeeCount
      : undefined,
    topic: normalizeString(reportObject.topic),
    summary: normalizeString(reportObject.summary),
    recordingRef: normalizeString(reportObject.audioUrl),
    startedAt: normalizeString(reportObject.actualStartedAt),
    endedAt: normalizeString(reportObject.actualEndedAt),
    completedAt: normalizeString(reportObject.completedAt),
    reportPatch: reportObject,
  })
}

export async function getSessionAttendees(
  sessionId: string
): Promise<ZoomAttendeeWithUser[]> {
  return prisma.zoomSessionAttendee.findMany({
    where: { sessionId },
    include: {
      user: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  })
}
