import { prisma } from '../../../db/client.js'
import { parseZoomPostReport } from './zoomPostReport.types.js'

export type ZoomCompletionDraftUnavailableReason =
  | 'session_not_found'
  | 'forbidden'
  | 'recording_missing'
  | 'transcript_missing'
  | 'session_ineligible'

export type ZoomCompletionDraftResult =
  | {
      available: true
      topic: string | null
      summary: string | null
      keyPoints: string[]
      recordingUrl: string | null
      scheduledAt: string
      durationMinutes: number | null
      bookingCount: number
      verifiedAttendanceCount: number | null
    }
  | {
      available: false
      reason: ZoomCompletionDraftUnavailableReason
    }

export type ZoomCompletionDraftActor = {
  userId: string
  role?: string | null
  expertId?: string | null
}

function isCoachAuthorized(actor: ZoomCompletionDraftActor, session: { expertId: string | null }) {
  const role = String(actor.role ?? '').toUpperCase()
  if (role === 'ADMIN' || role === 'SUPERADMIN') return true
  return Boolean(role === 'EXPERT' && actor.expertId && actor.expertId === session.expertId)
}

function normalizeText(value: unknown): string | null {
  const normalized = String(value ?? '').trim()
  return normalized.length > 0 ? normalized : null
}

export async function getZoomCompletionDraft(input: {
  sessionId: string
  actor: ZoomCompletionDraftActor
}): Promise<ZoomCompletionDraftResult> {
  const session = await prisma.zoomSession.findUnique({
    where: { id: input.sessionId },
    select: {
      id: true,
      expertId: true,
      topic: true,
      type: true,
      scheduledAt: true,
      status: true,
      postSessionReport: true,
      requests: true,
      attendees: { select: { userId: true, attended: true } },
    },
  })

  if (!session) {
    return { available: false, reason: 'session_not_found' }
  }

  if (!isCoachAuthorized(input.actor, session)) {
    return { available: false, reason: 'forbidden' }
  }

  const requests = session.requests && typeof session.requests === 'object' && !Array.isArray(session.requests)
    ? session.requests as Record<string, unknown> : null
  const requestType = typeof requests?.type === 'string' ? requests.type.trim().toLowerCase() : null
  if (session.status === 'CANCELLED' || session.status === 'COMPLETED' ||
      session.type !== 'GROUP' || (requestType !== null && requestType !== 'group_practice')) {
    return { available: false, reason: 'session_ineligible' }
  }

  const report = parseZoomPostReport(session.postSessionReport)
  const meta = requests ?? {}
  const durationMinutes = typeof meta.durationMinutes === 'number' && Number.isFinite(meta.durationMinutes) && meta.durationMinutes > 0 ? meta.durationMinutes : null

  return {
    available: true,
    topic: normalizeText(report?.topic) ?? session.topic,
    summary: normalizeText(report?.summary),
    keyPoints: report?.insights ?? [],
    recordingUrl: normalizeText(report?.audioUrl),
    scheduledAt: session.scheduledAt.toISOString(),
    durationMinutes,
    bookingCount: session.attendees.length,
    verifiedAttendanceCount: typeof report?.actualAttendeeCount === 'number' ? report.actualAttendeeCount : null,
  }
}
