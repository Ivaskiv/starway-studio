import { Input } from '@/ui/Input'
import { createUtcDateForTimeZone, KYIV_TIMEZONE } from '@/features/zoom/utils/zoomDateTime.utils'

export type DeadlineFields = { date: string; time: string }

export function deadlineFields(value?: string): DeadlineFields {
  const date = value ? new Date(value) : null
  if (!date || !Number.isFinite(date.getTime())) return { date: '', time: '23:59' }
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: KYIV_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function changedDeadline(fields: DeadlineFields, original?: string): string | undefined {
  const initial = deadlineFields(original)
  if (fields.date === initial.date && fields.time === initial.time) return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date) || !/^\d{2}:\d{2}$/.test(fields.time)) throw new Error('invalid_deadline')
  const [year, month, day] = fields.date.split('-').map(Number)
  const [hour, minute] = fields.time.split(':').map(Number)
  const guess = createUtcDateForTimeZone({ year, month, day, hour, minute, timeZone: KYIV_TIMEZONE })
  for (const shift of [0, -3600000, 3600000, -86400000, 86400000]) {
    const candidate = new Date(guess.getTime() + shift)
    if (!Number.isFinite(candidate.getTime())) continue
    const actual = deadlineFields(candidate.toISOString())
    if (actual.date === fields.date && actual.time === fields.time && candidate.getTime() > Date.now()) return candidate.toISOString()
  }
  throw new Error('invalid_deadline')
}

export function TaskDeadlineFields({ value, onChange, disabled }: { value: DeadlineFields; onChange: (value: DeadlineFields) => void; disabled?: boolean }) {
  return <div className="grid gap-2 sm:grid-cols-2">
    <Input label="Дедлайн" aria-label="Дедлайн" type="date" value={value.date} disabled={disabled} onChange={event => onChange({ ...value, date: event.target.value })} />
    <Input label="Час (за Києвом)" aria-label="Час дедлайну" type="time" value={value.time} disabled={disabled} onChange={event => onChange({ ...value, time: event.target.value })} />
  </div>
}

export function formatDeadline(value?: string): string | null {
  if (!value || !Number.isFinite(new Date(value).getTime())) return null
  return new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV_TIMEZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value))
}
