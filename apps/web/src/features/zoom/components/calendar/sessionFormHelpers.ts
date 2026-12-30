import type { AvailabilitySlot, ZoomSessionType } from '../../zoom.types'
import { createUtcDateForTimeZone, getTimeZoneDateParts, KYIV_TIMEZONE } from '../../utils/zoomDateTime.utils'

export const DEFAULT_GROUP_CAPACITY = 50
export const BATTLE_PARTICIPANTS_REQUIRED = 2
const DEFAULT_SUBMIT_ERROR_MESSAGE = 'Не вдалося зберегти Zoom-сесію. Спробуйте ще раз.'
const SCHEDULING_CONFLICT_ERROR_CODES = new Set([
  'coach_session_conflict',
  'user_session_conflict',
  'COMMERCE_SLOT_UNAVAILABLE',
])
const GENERIC_SUBMIT_ERROR_CLASS =
  'rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-white/70'
const CONFLICT_SUBMIT_ERROR_CLASS =
  'rounded-lg border border-red-300/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-100'
export const GROUP_SCHEDULE_WARNING_CLASS =
  'rounded-lg border border-amber-300/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100'
export const GROUP_SCHEDULE_INFO_CLASS =
  'rounded-lg border border-sky-300/25 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-100'
export const GROUP_SCHEDULE_SUCCESS_CLASS =
  'rounded-lg border border-emerald-300/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function getSessionFormSubmitErrorMessage(error: unknown): string {
  if (isRecord(error)) {
    const data = error.data
    if (isRecord(data)) {
      if (typeof data.message === 'string' && data.message.trim()) {
        return data.message.trim()
      }
      if (typeof data.error === 'string' && data.error.trim()) {
        return data.error.trim()
      }
    }

    if (typeof error.message === 'string' && error.message.trim()) {
      return error.message.trim()
    }
    if (typeof error.error === 'string' && error.error.trim()) {
      return error.error.trim()
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message.trim()
  }

  return DEFAULT_SUBMIT_ERROR_MESSAGE
}

export function isSessionSchedulingConflictError(error: unknown): boolean {
  if (!isRecord(error)) {
    return false
  }

  const data = error.data
  if (isRecord(data)) {
    return typeof data.error === 'string' && SCHEDULING_CONFLICT_ERROR_CODES.has(data.error)
  }

  return typeof error.error === 'string' && SCHEDULING_CONFLICT_ERROR_CODES.has(error.error)
}

export function getSessionFormSubmitErrorClassName(isConflict: boolean): string {
  return isConflict ? CONFLICT_SUBMIT_ERROR_CLASS : GENERIC_SUBMIT_ERROR_CLASS
}

export function formatDateInputValue(date: Date): string {
  const parts = getTimeZoneDateParts(date, KYIV_TIMEZONE)
  return `${String(parts.day).padStart(2, '0')}.${String(parts.month).padStart(2, '0')}.${parts.year}`
}

export function formatDatePickerValue(dateValue: string): string {
  const [day, month, year] = dateValue.split('.')
  if (!day || !month || !year) return ''
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function parseDatePickerValue(dateValue: string): string {
  const [year, month, day] = dateValue.split('-')
  if (!day || !month || !year) return ''
  return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`
}

export function formatTimeInputValue(date: Date): string {
  const parts = getTimeZoneDateParts(date, KYIV_TIMEZONE)
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}

export function buildScheduledAtIso(dateValue: string, timeValue: string): string {
  const [day, month, year] = dateValue.split('.').map(Number)
  const [hours, minutes] = timeValue.split(':').map(Number)
  return createUtcDateForTimeZone({
    year,
    month,
    day,
    hour: hours,
    minute: minutes,
    second: 0,
    millisecond: 0,
    timeZone: KYIV_TIMEZONE,
  }).toISOString()
}

export function getGroupPracticeScheduleState(
  dateValue: string,
  timeValue: string,
  slots: AvailabilitySlot[],
  availabilityLoaded: boolean,
): {
  kind: 'info' | 'warning' | 'success'
  message: string
  blocksCreation: boolean
  recommendedTime: string | null
} {
  if (!availabilityLoaded) {
    return {
      kind: 'info',
      message: 'Перевіряємо звичний графік коуча…',
      blocksCreation: true,
      recommendedTime: null,
    }
  }

  const groupSlots = slots.filter((slot) => slot.active && slot.sessionType === 'group_practice')
  if (groupSlots.length === 0) {
    return {
      kind: 'warning',
      message: 'У звичному графіку немає активної групової практики.',
      blocksCreation: true,
      recommendedTime: null,
    }
  }

  const [day, month, year] = dateValue.split('.').map(Number)
  const dayOfWeek = Number.isFinite(day) && Number.isFinite(month) && Number.isFinite(year)
    ? new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    : null
  const daySlots = dayOfWeek === null
    ? []
    : groupSlots.filter((slot) => slot.dayOfWeek === dayOfWeek)
  const recommendedTime = daySlots[0]
    ? `${String(daySlots[0].hour).padStart(2, '0')}:${String(daySlots[0].minute).padStart(2, '0')}`
    : null

  if (daySlots.length === 0) {
    return {
      kind: 'warning',
      message: 'На обраний день у звичному графіку немає групової практики.',
      blocksCreation: true,
      recommendedTime: null,
    }
  }

  const matchesTime = daySlots.some((slot) =>
    `${String(slot.hour).padStart(2, '0')}:${String(slot.minute).padStart(2, '0')}` === timeValue,
  )
  if (!matchesTime) {
    return {
      kind: 'warning',
      message: `Час групової практики має відповідати звичному графіку: ${daySlots.map((slot) => `${String(slot.hour).padStart(2, '0')}:${String(slot.minute).padStart(2, '0')}`).join(', ')}.`,
      blocksCreation: true,
      recommendedTime,
    }
  }

  return {
    kind: 'success',
    message: `Час відповідає звичному графіку: ${timeValue}.`,
    blocksCreation: false,
    recommendedTime,
  }
}

export function isSessionFormCreationBlocked(input: {
  isLoading: boolean
  isSubmitConflict: boolean
  date: string
  time: string
  topic: string
  type: ZoomSessionType
  maxAttendees: number
  groupScheduleBlocked: boolean
  participantUserId: string
  participantUserIds: string[]
}): boolean {
  if (input.isLoading || input.isSubmitConflict || !input.date.trim() || !input.time.trim() || !input.topic.trim()) {
    return true
  }
  if (input.type === 'group_practice') {
    return input.maxAttendees < 1 || input.groupScheduleBlocked
  }
  if (input.type === 'individual') return !input.participantUserId.trim()
  if (input.type === 'battle_review') {
    return input.participantUserIds.length !== BATTLE_PARTICIPANTS_REQUIRED
      || new Set(input.participantUserIds).size !== BATTLE_PARTICIPANTS_REQUIRED
  }
  return false
}
