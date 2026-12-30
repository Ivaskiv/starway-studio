import type { MicroTask } from '@/features/microTask/types/types'

export const UK_DAY_SHORT = [
  'Пн',
  'Вт',
  'Ср',
  'Чт',
  'Пт',
  'Сб',
  'Нд',
]

export const UK_MONTH_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
]

export function taskCalendarDate(task: MicroTask): string | null {
  if (task.activityDate) return task.activityDate
  if (!task.dueAt) return null
  const due = new Date(task.dueAt)
  return Number.isNaN(due.getTime()) ? null : formatCalendarDateValue(due)
}

export function formatCalendarDateValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseCalendarDateValue(value: string): Date | null {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day, 12)
}
