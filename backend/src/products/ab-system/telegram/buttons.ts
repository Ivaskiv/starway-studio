export type TelegramWebAppButton =
  | { text: string; web_app: { url: string } }
  | { text: string; url: string }

function normalizeEnvBaseUrl(value: string | undefined): string {
  return String(value ?? '').trim().replace(/\/$/, '')
}

function isTelegramSafeHttpsUrl(value: string): boolean {
  if (isBackendPublicUrl(value) && process.env.NODE_ENV === 'production') return false

  return (
    value.startsWith('https://') &&
    !value.includes('localhost') &&
    !value.includes('127.0.0.1')
  )
}

function originOf(value?: string | null): string | null {
  if (!value) return null

  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

function isBackendPublicUrl(value: string): boolean {
  const origin = originOf(value)
  if (!origin) return false

  return [
    process.env.PUBLIC_API_URL,
    process.env.TELEGRAM_WEBHOOK_URL,
    process.env.WAYFORPAY_CALLBACK_URL,
    process.env.BILLING_CALLBACK_URL,
  ].some(candidate => originOf(candidate) === origin)
}

export function buildWebAppButton(
  label: string,
  path: string,
): TelegramWebAppButton | null {
  const webappBase = normalizeEnvBaseUrl(process.env.TELEGRAM_WEBAPP_BASE_URL)

  // The website is not ready: without a safe Mini App base there is no button, not a link to the site.
  if (!isTelegramSafeHttpsUrl(webappBase)) {
    return null
  }

  return {
    text: label,
    web_app: { url: `${webappBase}${path}` },
  }
}
