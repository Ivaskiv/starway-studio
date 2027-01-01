type ApiFailure = { status?: number | string; data?: { error?: unknown; reason?: unknown; code?: unknown } | null }

const asFailure = (error: unknown): ApiFailure => (error && typeof error === 'object' ? error : {})

/** Saving an answer is idempotent, so a dropped connection or a server hiccup gets one quiet retry. */
export async function saveWithRetry<T>(save: () => Promise<T>, delayMs = 1200): Promise<T> {
  try {
    return await save()
  } catch (error) {
    const { status } = asFailure(error)
    const isTemporary = status === 'FETCH_ERROR' || status === 'TIMEOUT_ERROR' || (typeof status === 'number' && status >= 500)
    if (!isTemporary) throw error
    await new Promise(resolve => setTimeout(resolve, delayMs))
    return save()
  }
}

/** Tells the person what to do and keeps the short code that support needs. */
export function describeSaveFailure(error: unknown): string {
  const { status, data } = asFailure(error)
  const detail = [data?.reason, data?.code, data?.error].find(value => typeof value === 'string' && value !== 'Server error')
  const code = [status, detail].filter(Boolean).join(' · ')
  const text = status === 403
    ? 'Відповідь не збережено: доступ до щоденних питань зараз закритий.'
    : 'Не вдалося зберегти відповіді. Спробуйте ще раз.'
  return code ? `${text} (${code})` : text
}
