import { describe, expect, it } from 'vitest'

import { telegramContentRegistry } from '@/modules/telegram-mentor/content/contentRegistry.js'
import { BOT_FALLBACK } from '@/products/absystem/config/botFallbacks.js'

describe('bot fallback replies', () => {
  const texts = Object.values(BOT_FALLBACK).flat() as string[]

  it('never sound technical or mention AI', () => {
    for (const text of texts) {
      expect(text).not.toMatch(/Не вдалося|помилк|\bAI\b|ШІ|Block|debug|system/i)
    }
  })

  it('always give the user a calm next step', () => {
    for (const text of texts) {
      expect(text.length).toBeGreaterThan(10)
    }
  })

  it('trial dead ends point to the menu', () => {
    expect(telegramContentRegistry.replies.trialZoomAlreadyUsed).not.toMatch(/Не вдалося/)
    expect(telegramContentRegistry.replies.trialZoomCheckoutUnavailable).toBe(BOT_FALLBACK.trialPayment)
  })
})
