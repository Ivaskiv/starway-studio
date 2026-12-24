export * from './types.js'
export * from './html.js'
export * from './formatting.js'
export * from './send.js'
export * from './media.js'

const NAME_PLACEHOLDER = /telegram-guest|\b(?:guest|admin|bot|test|team)\b|команд/i
const NAME_INVALID_CHARS = /[&@#/_<>\d]|\p{Extended_Pictographic}/u

/** Returns a usable first name or null for empty values and technical placeholders. */
export function resolveGreetingName(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim()
  if (!name || NAME_PLACEHOLDER.test(name) || NAME_INVALID_CHARS.test(name)) return null
  return name
}
