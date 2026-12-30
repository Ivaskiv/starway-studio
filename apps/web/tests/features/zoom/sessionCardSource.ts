import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SESSION_CARD_FILES = [
  'SessionCard.tsx',
  'SessionCardBooking.tsx',
  'SessionCardCompletionForm.tsx',
  'SessionCardHeader.tsx',
  'SessionCardOutcome.tsx',
  'SessionCardPendingPayment.tsx',
  'sessionCompletion.ts',
  'useSessionCard.ts',
] as const

/** Source text of the whole session card, split over several files. Source-level assertions read it from this one place. */
export function readSessionCardSource(): string {
  return SESSION_CARD_FILES
    .map(file => readFileSync(resolve(process.cwd(), 'src/features/zoom/components/calendar', file), 'utf8'))
    .join('\n')
}
