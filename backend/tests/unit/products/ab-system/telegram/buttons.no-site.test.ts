import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildWebAppButton } from '../../../../../src/products/ab-system/telegram/buttons.ts'

describe('buildWebAppButton without a Mini App base', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('returns no button instead of a link to the website', () => {
    vi.stubEnv('TELEGRAM_WEBAPP_BASE_URL', '')
    vi.stubEnv('FRONTEND_URL', 'https://site.example')
    expect(buildWebAppButton('Mini App', '/ab-test')).toBeNull()
  })

  it('keeps the Mini App button when the base is a safe https url', () => {
    vi.stubEnv('TELEGRAM_WEBAPP_BASE_URL', 'https://app.example')
    expect(buildWebAppButton('Mini App', '/ab-test')).toEqual({ text: 'Mini App', web_app: { url: 'https://app.example/ab-test' } })
  })
})
