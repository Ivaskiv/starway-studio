import { CheckCircle2, Clock3, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { STATUS_TONES } from './statusTones'
import { StatusIconTip } from './StatusIconTip'

// Commerce statuses are shown as coloured icons; the text stays for screen readers.
const COMMERCE_ICONS: Record<string, { Icon: LucideIcon; tone: string }> = {
  'ОЧІКУЄ ДІЇ КОУЧА': { Icon: Clock3, tone: STATUS_TONES.awaiting.icon },
  'ОЧІКУЄ ОПЛАТИ': { Icon: Clock3, tone: STATUS_TONES.awaiting.icon },
  'ОПЛАЧЕНО': { Icon: CheckCircle2, tone: STATUS_TONES.done.icon },
  'ЗАПИТ ЗАКРИТО': { Icon: XCircle, tone: STATUS_TONES.failed.icon },
  'СКАСОВАНО': { Icon: XCircle, tone: STATUS_TONES.failed.icon },
  'ВІДХИЛЕНО': { Icon: XCircle, tone: STATUS_TONES.failed.icon },
}

export function hasCommerceIcon(label: string | null | undefined): boolean {
  return Boolean(label && COMMERCE_ICONS[label])
}

export function CommerceStatusLabel({ label, size }: { label: string | null | undefined; size?: 'sm' | 'lg' }) {
  if (!label) return null
  const entry = COMMERCE_ICONS[label]
  if (!entry) return <>{label}</>
  return <StatusIconTip Icon={entry.Icon} tone={entry.tone} label={label} size={size} />
}
