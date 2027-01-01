import { NotificationType } from '@starway/db/prisma-client'

/**
 * Reminders that must never pile up in the user's chat: a newer one replaces the older one.
 * One user, one chat, one actionable daily reminder at a time.
 */
export const REPLACEABLE_REMINDER_TYPES: readonly NotificationType[] = [
  NotificationType.DAILY_MORNING,
  NotificationType.DAILY_EVENING,
]

/** Older records are not worth a Telegram call: the chat history above that is the user's own. */
export const REPLACEMENT_LOOKBACK_DAYS = 14
export const REPLACEMENT_MAX_CANDIDATES = 30

const TELEGRAM_MESSAGE_ID = /^\d{1,15}$/

export type TelegramRemovalOutcome = 'removed' | 'keyboard_removed' | 'gone' | 'unreachable' | 'failed'
export type TelegramErrorKind = 'gone' | 'undeletable' | 'unreachable' | 'failed'

export interface ReminderCandidate {
  id: string
  data: unknown
}

export interface ReminderReplacementPorts {
  findCandidates(input: {
    userId: string
    types: readonly NotificationType[]
    excludeId: string
    since: Date
    limit: number
  }): Promise<ReminderCandidate[]>
  removeMessage(messageId: string): Promise<TelegramRemovalOutcome>
  markSuperseded(id: string, data: Record<string, unknown>): Promise<void>
}

export interface TelegramMessageApi {
  deleteMessage(messageId: number): Promise<unknown>
  clearKeyboard(messageId: number): Promise<unknown>
}

export interface ReminderReplacementResult {
  processed: number
  failed: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isReplaceableReminderType(type: NotificationType | null | undefined): boolean {
  return type != null && REPLACEABLE_REMINDER_TYPES.includes(type)
}

/** Message ids stored on the notification when it was delivered; anything malformed is ignored. */
export function readTelegramMessageIds(data: unknown): string[] {
  if (!isRecord(data) || !Array.isArray(data.telegramMessageIds)) return []
  const ids = data.telegramMessageIds.filter(
    (value): value is string => typeof value === 'string' && TELEGRAM_MESSAGE_ID.test(value),
  )
  return [...new Set(ids)]
}

export function isSuperseded(data: unknown): boolean {
  return isRecord(data) && typeof data.telegramSupersededAt === 'string' && data.telegramSupersededAt.length > 0
}

/** A finished morning is the person's diary line, not a stale reminder: it stays in the chat. */
export function isRecorded(data: unknown): boolean {
  return isRecord(data) && typeof data.telegramRecordedAt === 'string' && data.telegramRecordedAt.length > 0
}

export function classifyTelegramError(error: unknown): TelegramErrorKind {
  const source = isRecord(error) ? error : {}
  const response = isRecord(source.response) ? source.response : {}
  const description = String(response.description ?? source.description ?? source.message ?? '').toLowerCase()
  const code = Number(response.error_code ?? source.code ?? 0)

  if (
    description.includes('message to delete not found')
    || description.includes('message to edit not found')
    || description.includes('message is not modified')
    || description.includes('message_id_invalid')
  ) {
    return 'gone'
  }
  if (description.includes("can't be deleted")) return 'undeletable'
  if (
    code === 403
    || description.includes('bot was blocked')
    || description.includes('user is deactivated')
    || description.includes('chat not found')
  ) {
    return 'unreachable'
  }
  return 'failed'
}

/**
 * Removes one reminder from the chat. Delete first; if Telegram refuses (older than 48h),
 * strip the buttons so the stale reminder can no longer be acted on.
 */
export async function removeTelegramMessage(
  api: TelegramMessageApi,
  messageId: string,
): Promise<TelegramRemovalOutcome> {
  const id = Number(messageId)
  if (!Number.isSafeInteger(id) || id <= 0) return 'gone'

  try {
    await api.deleteMessage(id)
    return 'removed'
  } catch (error) {
    const kind = classifyTelegramError(error)
    if (kind === 'gone') return 'gone'
    if (kind === 'unreachable') return 'unreachable'
    if (kind === 'failed') return 'failed'
  }

  try {
    await api.clearKeyboard(id)
    return 'keyboard_removed'
  } catch (error) {
    const kind = classifyTelegramError(error)
    if (kind === 'gone') return 'keyboard_removed'
    return kind === 'unreachable' ? 'unreachable' : 'failed'
  }
}

/**
 * Removes the user's earlier reminders from the chat after a newer one was delivered.
 * Never throws: the new reminder is already delivered. A record is marked only when every
 * one of its messages was handled, so a transient Telegram failure is retried next time.
 */
export async function replacePreviousReminders(
  ports: ReminderReplacementPorts,
  input: { userId: string; currentNotificationId: string; now?: Date },
): Promise<ReminderReplacementResult> {
  const now = input.now ?? new Date()
  const result: ReminderReplacementResult = { processed: 0, failed: 0 }

  let candidates: ReminderCandidate[]
  try {
    candidates = await ports.findCandidates({
      userId: input.userId,
      types: REPLACEABLE_REMINDER_TYPES,
      excludeId: input.currentNotificationId,
      since: new Date(now.getTime() - REPLACEMENT_LOOKBACK_DAYS * 86_400_000),
      limit: REPLACEMENT_MAX_CANDIDATES,
    })
  } catch {
    return { processed: 0, failed: 1 }
  }

  for (const candidate of candidates) {
    const messageIds = readTelegramMessageIds(candidate.data)
    if (!messageIds.length || isSuperseded(candidate.data) || isRecorded(candidate.data)) continue

    let handled = true
    for (const messageId of messageIds) {
      let outcome: TelegramRemovalOutcome
      try {
        outcome = await ports.removeMessage(messageId)
      } catch {
        outcome = 'failed'
      }
      if (outcome === 'failed') handled = false
    }

    if (!handled) {
      result.failed += 1
      continue
    }

    try {
      await ports.markSuperseded(candidate.id, {
        ...(isRecord(candidate.data) ? candidate.data : {}),
        telegramSupersededAt: now.toISOString(),
      })
      result.processed += 1
    } catch {
      result.failed += 1
    }
  }

  return result
}
