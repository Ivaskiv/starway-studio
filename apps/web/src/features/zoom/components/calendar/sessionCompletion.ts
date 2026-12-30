import type { ZoomCompletionPayload } from '../../zoom.types'

export type CompletionPayloadInput = {
  actualParticipantUserIds: string[]
  attendeeCount: string
  maxAttendeeCount?: number
  outcomeTopic: string
  summary: string
  recordingRef: string
}

export function buildZoomCompletionPayload({
  actualParticipantUserIds,
  attendeeCount,
  maxAttendeeCount,
  outcomeTopic,
  summary,
  recordingRef,
}: CompletionPayloadInput): ZoomCompletionPayload {
  const payload: ZoomCompletionPayload = {}

  if (actualParticipantUserIds.length > 0) {
    payload.actualParticipantUserIds = actualParticipantUserIds
  }

  const parsedCount = Number(attendeeCount)
  if (attendeeCount.trim() && Number.isFinite(parsedCount) && parsedCount >= 0) {
    const normalizedCount = Math.floor(parsedCount)
    payload.attendeeCount = maxAttendeeCount !== undefined
      ? Math.min(normalizedCount, maxAttendeeCount)
      : normalizedCount
  }

  if (outcomeTopic.trim()) payload.topic = outcomeTopic.trim()
  if (summary.trim()) payload.summary = summary.trim()
  if (recordingRef.trim()) payload.recordingRef = recordingRef.trim()

  return payload
}
