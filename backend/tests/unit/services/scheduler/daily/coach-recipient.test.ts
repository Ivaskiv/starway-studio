import { afterEach, expect, it, vi } from 'vitest'
import { getCoachChatId } from '../../../../../src/services/scheduler/daily/shared.ts'

afterEach(() => vi.unstubAllEnvs())

it('sends coach reports to the coach chat and keeps the ops chat as the backup', () => {
  vi.stubEnv('STARWAY_OPS_CHAT_ID', 'ops')
  vi.stubEnv('COACH_TELEGRAM_ID', undefined)
  vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', 'coach')
  expect(getCoachChatId()).toBe('coach')
  vi.stubEnv('TEST_COACH_MENTOR_TELEGRAM_ID', '')
  expect(getCoachChatId()).toBe('ops')
})
