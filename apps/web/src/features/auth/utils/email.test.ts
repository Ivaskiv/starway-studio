import { describe, expect, it } from 'vitest'
import { getRealEmail, isPlaceholderEmail } from './email'

describe('placeholder email', () => {
  it('hides technical telegram addresses', () => {
    expect(isPlaceholderEmail('tg.630111093@placeholder.starway.app')).toBe(true)
    expect(isPlaceholderEmail('telegram-guest-1@x.app')).toBe(true)
    expect(isPlaceholderEmail(null)).toBe(true)
    expect(getRealEmail('tg.1@placeholder.starway.app')).toBeNull()
  })
  it('keeps a real email', () => {
    expect(getRealEmail(' vira@example.com ')).toBe('vira@example.com')
  })
})
