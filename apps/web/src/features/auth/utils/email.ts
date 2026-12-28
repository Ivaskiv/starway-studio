/** Technical addresses created for Telegram sign-ups; they are not the user's email and must never be shown. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  const value = (email ?? '').trim().toLowerCase()
  if (!value) return true
  return value.endsWith('@placeholder.starway.app') || value.startsWith('telegram-guest-') || value.startsWith('tg.')
}

/** The user's real email, or null when only a technical placeholder exists. */
export function getRealEmail(email: string | null | undefined): string | null {
  return isPlaceholderEmail(email) ? null : (email ?? '').trim()
}
