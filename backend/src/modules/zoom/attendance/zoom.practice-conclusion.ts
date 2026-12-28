import { prisma } from '../../../db/client.js'
import { trackEvent } from '../../events/service.js'
import { grantReward } from '../../gamification/service.js'
import { awardKeys } from '../../gamification/gamification.rules.js'
import { classifySession, localDay } from './zoom.attendance.rewards.js'

/** A conclusion can be linked to a practice that ended within this window. */
export const CONCLUSION_WINDOW_MS = 24 * 60 * 60 * 1000
export const CONCLUSION_MAX_LENGTH = 2000
export const PRACTICE_CONCLUSION_EVENT = 'PRACTICE_CONCLUSION_SAVED'

export interface ConclusionCandidate {
  sessionId: string
  scheduledAt: Date
  topic: string
}

/** Group practices the user really attended (coach-confirmed) during the last 24 hours. */
export async function findConclusionCandidates(userId: string, now: Date = new Date()): Promise<ConclusionCandidate[]> {
  const rows = await prisma.zoomSessionAttendee.findMany({
    where: {
      userId,
      attended: true,
      session: { status: 'COMPLETED', scheduledAt: { gte: new Date(now.getTime() - CONCLUSION_WINDOW_MS), lte: now } },
    },
    include: { session: { select: { id: true, topic: true, type: true, requests: true, scheduledAt: true } } },
    orderBy: { session: { scheduledAt: 'desc' } },
  })
  return rows
    .filter(row => classifySession(row.session) === 'group_practice')
    .map(row => ({ sessionId: row.session.id, scheduledAt: row.session.scheduledAt, topic: row.session.topic }))
}

export interface SaveConclusionResult {
  /** True when the conclusion is linked to a confirmed practice. */
  linked: boolean
  /** True when the history badge was created by this call (not a repeat). */
  badgeCreated: boolean
}

/**
 * A voluntary conclusion: 0 points. When it is linked to an attended practice it also leaves a badge
 * in the history, once per practice. The text is stored only in the audit event and is never shown in the history.
 */
export async function savePracticeConclusion(input: { userId: string; sessionId: string | null; text: string; now?: Date }): Promise<SaveConclusionResult> {
  const text = input.text.trim().slice(0, CONCLUSION_MAX_LENGTH)
  if (!text) throw new Error('CONCLUSION_EMPTY')

  let sessionId: string | null = null
  if (input.sessionId) {
    const candidates = await findConclusionCandidates(input.userId, input.now)
    sessionId = candidates.find(item => item.sessionId === input.sessionId)?.sessionId ?? null
  }

  await trackEvent({
    userId: input.userId,
    type: PRACTICE_CONCLUSION_EVENT,
    source: 'telegram',
    payload: { sessionId, text, linked: Boolean(sessionId) },
  })
  if (!sessionId) return { linked: false, badgeCreated: false }

  const session = await prisma.zoomSession.findUnique({ where: { id: sessionId }, select: { scheduledAt: true } })
  const preference = await prisma.notificationPreference.findUnique({ where: { userId: input.userId }, select: { timezone: true } })
  const day = localDay(session?.scheduledAt ?? input.now ?? new Date(), preference?.timezone ?? 'Europe/Kyiv')
  const result = await grantReward(input.userId, { xp: 0 }, { awardKey: awardKeys.conclusion(day, sessionId) })
  return { linked: true, badgeCreated: result.granted }
}
