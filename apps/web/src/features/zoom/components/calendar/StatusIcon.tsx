import type { LucideIcon } from 'lucide-react'
import { AlertCircle, CheckCircle2, CircleDot, Clock3, MinusCircle, Target } from 'lucide-react'

import { StatusIconTip } from './StatusIconTip'

// Status is shown as a coloured icon; the text stays for screen readers and the tooltip.
export const STATUS_ICONS: Record<string, { Icon: LucideIcon; tone: string }> = {
  'Виконано': { Icon: CheckCircle2, tone: 'text-emerald-300' },
  'Заплановано': { Icon: Clock3, tone: 'text-sky-300' },
  'У процесі': { Icon: CircleDot, tone: 'text-amber-300' },
  'Активне': { Icon: Target, tone: 'text-violet-300' },
  'Пропущено': { Icon: MinusCircle, tone: 'text-slate-400' },
  'Прострочено': { Icon: AlertCircle, tone: 'text-rose-300' },
}

export function StatusIcon({ label, size }: { label: string | undefined; size?: 'sm' | 'lg' }) {
  const entry = label ? STATUS_ICONS[label] : undefined
  if (!label) return null
  if (!entry) return <span className="text-[10px] text-white/60">{label}</span>
  return <StatusIconTip Icon={entry.Icon} tone={entry.tone} label={label} size={size} />
}

export const taskStatusLabel: Record<string, string> = {
  PENDING: 'Активне', manual: 'Активне', COMPLETED: 'Виконано', skipped: 'Пропущено', expired: 'Прострочено',
}
