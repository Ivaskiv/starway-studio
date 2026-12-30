import type { LucideIcon } from 'lucide-react'
import { AlertCircle, CheckCircle2, CircleDot, Clock3, MinusCircle, PencilLine, Target } from 'lucide-react'

import { STATUS_TONES } from './statusTones'
import { StatusIconTip } from './StatusIconTip'

// Status is shown as a coloured icon; the text stays for screen readers and the tooltip.
export const STATUS_ICONS: Record<string, { Icon: LucideIcon; tone: string }> = {
  'Виконано': { Icon: CheckCircle2, tone: STATUS_TONES.done.icon },
  'Заплановано': { Icon: Clock3, tone: STATUS_TONES.upcoming.icon },
  'Очікує відповіді': { Icon: PencilLine, tone: STATUS_TONES.awaiting.icon },
  'У процесі': { Icon: CircleDot, tone: STATUS_TONES.awaiting.icon },
  'Активне': { Icon: Target, tone: STATUS_TONES.awaiting.icon },
  'Пропущено': { Icon: MinusCircle, tone: STATUS_TONES.missed.icon },
  'Прострочено': { Icon: AlertCircle, tone: STATUS_TONES.failed.icon },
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
