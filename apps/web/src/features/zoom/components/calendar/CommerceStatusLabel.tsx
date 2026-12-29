import { AlertCircle, CheckCircle2, Clock3, XCircle } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

// Commerce statuses are shown as coloured icons; the text stays for screen readers.
const COMMERCE_ICONS: Record<string, { Icon: LucideIcon; tone: string }> = {
  'ОЧІКУЄ ДІЇ КОУЧА': { Icon: Clock3, tone: 'text-amber-300' },
  'ОЧІКУЄ ОПЛАТИ': { Icon: Clock3, tone: 'text-amber-300' },
  'ОПЛАЧЕНО': { Icon: CheckCircle2, tone: 'text-emerald-300' },
  'ЧАС ОПЛАТИ ВИЧЕРПАНО': { Icon: AlertCircle, tone: 'text-rose-300' },
  'СКАСОВАНО': { Icon: XCircle, tone: 'text-rose-300' },
  'ВІДХИЛЕНО': { Icon: XCircle, tone: 'text-rose-300' },
}

export function CommerceStatusLabel({ label }: { label: string | null | undefined }) {
  if (!label) return null
  const entry = COMMERCE_ICONS[label]
  if (!entry) return <>{label}</>
  const { Icon, tone } = entry
  return (
    <span className={`inline-flex items-center align-middle ${tone}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{label}</span>
    </span>
  )
}
