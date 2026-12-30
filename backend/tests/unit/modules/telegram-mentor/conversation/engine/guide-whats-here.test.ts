import { describe, expect, it } from 'vitest'

import { GUIDE_WHATS_HERE } from '@/products/absystem/config/guide.js'
import { telegramContentRegistry } from '@/modules/telegram-mentor/content/contentRegistry.js'

describe('guide «Що тут є»', () => {
  it('routes the phrase to the existing help scenario', () => {
    const triggers: readonly string[] = telegramContentRegistry.routes.helpTriggers
    expect(triggers).toContain('що тут є')
    expect(triggers).toContain('меню')
  })

  it('lists the sections without system or AI wording and stays short', () => {
    const text = GUIDE_WHATS_HERE.text
    expect(text).toContain('ФОКУС')
    expect(text).toContain('Тест')
    expect(text.split('\n').length).toBeLessThanOrEqual(10)
    expect(text).not.toMatch(/\bAI\b|\bШІ\b|штучн|сайт|бот згенер/i)
  })
})
