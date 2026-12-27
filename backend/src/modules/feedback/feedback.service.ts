import { Prisma } from '@starway/db/prisma-client'
import { prisma } from '../../db/client.js'
import { getJournalDayAnchor } from '../daily-cycle/helpers.js'

export const FEEDBACK_CATEGORIES = ['CHANGE', 'ADD', 'BUG', 'GOOD'] as const
export const FEEDBACK_SOURCES = ['MINI_APP', 'TELEGRAM', 'WEB'] as const
export const FEEDBACK_MAX_TEXT_LENGTH = 2000
export const FEEDBACK_MIN_TEXT_LENGTH = 3
/** Ratings up to this value require a written comment. */
export const FEEDBACK_TEXT_REQUIRED_UP_TO_RATING = 3

const SCREEN_PATTERN = /^[a-z0-9_-]{1,40}$/

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number]
export type FeedbackSource = (typeof FEEDBACK_SOURCES)[number]

export interface FeedbackInput {
  rating: number
  category: FeedbackCategory
  text: string | null
  screen: string | null
  source: FeedbackSource
}

export type FeedbackSubmitResult =
  | { ok: true; id: string }
  | { ok: false; error: 'invalid_feedback' | 'daily_limit' }

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value)

export function parseFeedbackInput(body: unknown): FeedbackInput | null {
  if (!body || typeof body !== 'object') return null
  const raw = body as Record<string, unknown>
  const { rating, category } = raw
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) return null
  if (!isOneOf(FEEDBACK_CATEGORIES, category)) return null

  const text = typeof raw.text === 'string' ? raw.text.trim() : ''
  if (text.length > FEEDBACK_MAX_TEXT_LENGTH) return null
  if (rating <= FEEDBACK_TEXT_REQUIRED_UP_TO_RATING && text.length < FEEDBACK_MIN_TEXT_LENGTH) return null

  const source = raw.source === undefined ? 'MINI_APP' : raw.source
  if (!isOneOf(FEEDBACK_SOURCES, source)) return null

  const screen = raw.screen === undefined || raw.screen === null ? null : raw.screen
  if (screen !== null && (typeof screen !== 'string' || !SCREEN_PATTERN.test(screen))) return null

  return { rating, category, text: text.length ? text : null, screen, source }
}

/** One feedback per user per journal day: the unique key makes the limit atomic. */
export const feedbackDedupeKey = (now: Date = new Date()): string =>
  `day:${getJournalDayAnchor(now).toISOString().slice(0, 10)}`

export async function submitFeedback(userId: string, body: unknown): Promise<FeedbackSubmitResult> {
  const input = parseFeedbackInput(body)
  if (!input) return { ok: false, error: 'invalid_feedback' }
  try {
    const created = await prisma.appFeedback.create({
      data: { userId, ...input, dedupeKey: feedbackDedupeKey() },
      select: { id: true },
    })
    return { ok: true, id: created.id }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { ok: false, error: 'daily_limit' }
    }
    throw error
  }
}
