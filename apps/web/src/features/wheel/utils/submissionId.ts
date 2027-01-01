import type { WheelScore } from '@/features/wheel/types/wheel.types'

export type WheelSubmission = { id: string; key: string }

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // Older Telegram windows have no randomUUID.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

/** Sending the same scores again keeps the id; changed scores are a different result and get a new one. */
export function resolveSubmissionId(previous: WheelSubmission | null, scores: WheelScore[]): WheelSubmission {
  const key = scores.map(({ categoryId, score }) => `${categoryId}:${score}`).join('|')
  return previous?.key === key ? previous : { id: createUuid(), key }
}
