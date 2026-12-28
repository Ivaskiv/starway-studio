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

export const FEEDBACK_SUMMARY_ROLES: readonly string[] = ['EXPERT', 'SUPERADMIN']

/** Ratings up to this value are urgent: they reach the coach right away and count as "needs attention". */
export const FEEDBACK_URGENT_RATING_MAX = 2

/** NEW and NOTIFIED are system states; the coach moves a feedback to IN_PROGRESS and then DONE. */
export const COACH_FEEDBACK_STATUSES = ['IN_PROGRESS', 'DONE'] as const
export type CoachFeedbackStatus = (typeof COACH_FEEDBACK_STATUSES)[number]
const UNHANDLED_STATUSES = ['NEW', 'NOTIFIED'] as const
const FEEDBACK_ID_PATTERN = /^[0-9a-f-]{36}$/i

export function parseCoachFeedbackStatus(raw: unknown): CoachFeedbackStatus | null {
  return COACH_FEEDBACK_STATUSES.find((status) => status === raw) ?? null
}

export const isFeedbackId = (raw: unknown): raw is string => typeof raw === 'string' && FEEDBACK_ID_PATTERN.test(raw)

/** Idempotent: setting the same status again is a no-op that still reports success. */
export async function setFeedbackStatus(id: string, status: CoachFeedbackStatus): Promise<'ok' | 'not_found'> {
  const { count } = await prisma.appFeedback.updateMany({ where: { id }, data: { status } })
  return count === 1 ? 'ok' : 'not_found'
}
const SUMMARY_DEFAULT_DAYS = 30
const SUMMARY_MAX_DAYS = 365
const SUMMARY_RECENT_LIMIT = 50

export type FeedbackSummary = {
  days: number
  total: number
  needsAttention: number
  average: number | null
  byRating: Record<number, number>
  byCategory: Record<string, number>
  recent: Array<{
    id: string
    rating: number
    category: string
    text: string | null
    screen: string | null
    status: string
    createdAt: string
    author: string
  }>
}

export function parseSummaryDays(raw: unknown): number {
  const value = typeof raw === 'string' ? Number(raw) : Number.NaN
  if (!Number.isInteger(value) || value < 1) return SUMMARY_DEFAULT_DAYS
  return Math.min(value, SUMMARY_MAX_DAYS)
}

/** Aggregates are computed by the database; only the latest rows are loaded. */
export async function getFeedbackSummary(days: number, now: Date = new Date()): Promise<FeedbackSummary> {
  const where = { createdAt: { gte: new Date(now.getTime() - days * 86_400_000) } }
  const [ratings, categories, average, needsAttention, recent] = await Promise.all([
    prisma.appFeedback.groupBy({ by: ['rating'], where, _count: { _all: true } }),
    prisma.appFeedback.groupBy({ by: ['category'], where, _count: { _all: true } }),
    prisma.appFeedback.aggregate({ where, _avg: { rating: true } }),
    prisma.appFeedback.count({
      where: { ...where, rating: { lte: FEEDBACK_URGENT_RATING_MAX }, status: { in: [...UNHANDLED_STATUSES] } },
    }),
    prisma.appFeedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: SUMMARY_RECENT_LIMIT,
      select: {
        id: true, rating: true, category: true, text: true, screen: true, status: true, createdAt: true,
        user: { select: { firstName: true, lastName: true, telegramUserName: true } },
      },
    }),
  ])
  const byRating: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  for (const row of ratings) byRating[row.rating] = row._count._all
  const byCategory: Record<string, number> = {}
  for (const row of categories) byCategory[row.category] = row._count._all
  return {
    days,
    total: Object.values(byRating).reduce((sum, count) => sum + count, 0),
    needsAttention,
    average: average._avg.rating === null ? null : Math.round(average._avg.rating * 10) / 10,
    byRating,
    byCategory,
    recent: recent.map((row) => ({
      id: row.id,
      rating: row.rating,
      category: row.category,
      text: row.text,
      screen: row.screen,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      author: [row.user.firstName, row.user.lastName].filter(Boolean).join(' ').trim()
        || (row.user.telegramUserName ? `@${row.user.telegramUserName}` : 'Користувач'),
    })),
  }
}
