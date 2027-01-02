export const COACH_DIALOGUE_UNAVAILABLE_TEXT =
  'Зараз відповідь не склалася. Твоє повідомлення лишилося в полі, надішли його ще раз за хвилину.'

export type CoachUnavailableCode = 'K1' | 'K2' | 'K3' | 'K0'

function collectText(error: unknown, depth = 0): string {
  if (!error || depth > 4) return ''
  if (!(error instanceof Error)) return typeof error === 'string' ? error : ''
  const { status, code, cause } = error as Error & { status?: unknown; code?: unknown }
  return [error.name, error.message, String(status ?? ''), String(code ?? ''), collectText(cause, depth + 1)].join(' ')
}

/** Short code for support, never a technical text for the person: K1 key, K2 quota or limit, K3 no answer in time, K0 other. */
export function coachUnavailableCode(error: unknown): CoachUnavailableCode {
  const text = collectText(error).toLowerCase()
  if (/api.?key|credential|unauthorized|authentication|\b401\b|failed to create provider/.test(text)) return 'K1'
  if (/quota|rate.?limit|billing|\b429\b/.test(text)) return 'K2'
  if (/timeout|timed out|abort|connection|econn|network/.test(text)) return 'K3'
  return 'K0'
}
