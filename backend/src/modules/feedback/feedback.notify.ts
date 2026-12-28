import { prisma } from '../../db/client.js'
import { sendOpsTelegramMessage } from '../../lib/telegram.js'
import { escapeHtml } from '../../services/scheduler/daily/shared.js'
import { FEEDBACK_URGENT_RATING_MAX } from './feedback.service.js'

/** Ratings up to this value are sent to the coach right away. */
export const URGENT_RATING_MAX = FEEDBACK_URGENT_RATING_MAX
const DIGEST_LIMIT = 30
const TEXT_PREVIEW = 400

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  CHANGE: 'Що змінити',
  ADD: 'Що додати',
  BUG: 'Щось не працює',
  GOOD: 'Усе добре',
}

export type FeedbackNotifyRow = {
  id: string
  rating: number
  category: string
  text: string | null
  createdAt: Date
  user: { firstName: string | null; lastName: string | null; telegramUserName: string | null }
}

const SELECT = {
  id: true,
  rating: true,
  category: true,
  text: true,
  createdAt: true,
  user: { select: { firstName: true, lastName: true, telegramUserName: true } },
} as const

function authorLabel(row: FeedbackNotifyRow): string {
  const name = [row.user.firstName, row.user.lastName].filter(Boolean).join(' ').trim()
  const handle = row.user.telegramUserName ? `@${row.user.telegramUserName}` : ''
  return escapeHtml([name, handle].filter(Boolean).join(' ') || 'Користувач')
}

function preview(text: string | null): string | null {
  const value = text?.trim()
  if (!value) return null
  return escapeHtml(value.length > TEXT_PREVIEW ? `${value.slice(0, TEXT_PREVIEW)}…` : value)
}

function line(row: FeedbackNotifyRow): string {
  const category = CATEGORY_LABELS[row.category] ?? row.category
  const body = preview(row.text)
  return [`<b>${row.rating}/5</b> · ${escapeHtml(category)} · ${authorLabel(row)}`, body].filter(Boolean).join('\n')
}

export const buildUrgentFeedbackText = (row: FeedbackNotifyRow): string =>
  ['Відгук потребує уваги', '', line(row)].join('\n')

export const buildFeedbackDigestText = (rows: readonly FeedbackNotifyRow[]): string =>
  [`Відгуки за день: ${rows.length}`, '', ...rows.map(line).flatMap((item, index) => (index ? ['', item] : [item]))].join('\n')

/**
 * Claim = atomic NEW -> NOTIFIED transition. Only rows claimed by this run are sent,
 * so overlapping runs or a restart cannot send the same feedback twice.
 * A failed send returns the claimed rows to NEW for the next run.
 */
async function claim(ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const claimed = new Set<string>()
  for (const id of ids) {
    const { count } = await prisma.appFeedback.updateMany({ where: { id, status: 'NEW' }, data: { status: 'NOTIFIED' } })
    if (count === 1) claimed.add(id)
  }
  return claimed
}

const release = async (ids: readonly string[]): Promise<void> => {
  if (ids.length === 0) return
  await prisma.appFeedback.updateMany({ where: { id: { in: [...ids] }, status: 'NOTIFIED' }, data: { status: 'NEW' } })
}

export async function notifyUrgentFeedback(): Promise<number> {
  const rows = await prisma.appFeedback.findMany({
    where: { status: 'NEW', rating: { lte: URGENT_RATING_MAX } },
    orderBy: { createdAt: 'asc' },
    take: DIGEST_LIMIT,
    select: SELECT,
  })
  const claimed = await claim(rows.map((row) => row.id))
  let sent = 0
  for (const row of rows) {
    if (!claimed.has(row.id)) continue
    const delivered = await sendOpsTelegramMessage(buildUrgentFeedbackText(row), { parse_mode: 'HTML' }, {
      messageType: 'app_feedback_urgent',
      source: 'notifyUrgentFeedback',
    })
    if (delivered) sent += 1
    else await release([row.id])
  }
  return sent
}

export async function sendFeedbackDigest(): Promise<number> {
  const rows = await prisma.appFeedback.findMany({
    where: { status: 'NEW', rating: { gt: URGENT_RATING_MAX } },
    orderBy: { createdAt: 'asc' },
    take: DIGEST_LIMIT,
    select: SELECT,
  })
  const claimed = await claim(rows.map((row) => row.id))
  const batch = rows.filter((row) => claimed.has(row.id))
  if (batch.length === 0) return 0
  const delivered = await sendOpsTelegramMessage(buildFeedbackDigestText(batch), {
    parse_mode: 'HTML',
    disable_notification: true,
  }, { messageType: 'app_feedback_digest', source: 'sendFeedbackDigest' })
  if (!delivered) {
    await release(batch.map((row) => row.id))
    return 0
  }
  return batch.length
}
