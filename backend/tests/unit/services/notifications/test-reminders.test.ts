import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findUser: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: { user: { findFirst: mocks.findUser } } }))

import { buildUserReminderSamples, mayTestReminders, replyWithSamples } from '@/services/notifications/testReminders.ts'

const ctx = (type: string) => ({ from: { id: 42 }, chat: { id: 42, type }, reply: vi.fn().mockResolvedValue({}) })

beforeEach(() => vi.clearAllMocks())

it('is open only to a super admin in a private chat', async () => {
  mocks.findUser.mockResolvedValue({ id: 'admin' })
  expect(await mayTestReminders(ctx('private') as never)).toBe(true)
  expect(mocks.findUser.mock.calls[0]![0].where).toMatchObject({ role: 'SUPERADMIN' })
  expect(await mayTestReminders(ctx('supergroup') as never)).toBe(false)
  mocks.findUser.mockResolvedValue(null)
  const stranger = ctx('private')
  expect(await mayTestReminders(stranger as never)).toBe(false)
  expect(stranger.reply.mock.calls[0]![0]).toContain('з акаунта адміністратора')
})

it('replies with every variant in the same chat and marks each as a test', async () => {
  const samples = await buildUserReminderSamples()
  expect(samples).toHaveLength(9)
  const rhythm = JSON.stringify(samples[5]!.replyMarkup)
  expect(rhythm).toContain('morning_rhythm:test_pause')

  expect(samples[7]!.html).toContain('Одна дія на сьогодні')
  expect(samples[8]!.html).toContain('Ще відкрита дія: Дзвінок бухгалтеру')

  const context = ctx('private')
  await replyWithSamples(context as never, samples)
  expect(context.reply).toHaveBeenCalledTimes(9)
  for (const [text] of context.reply.mock.calls) expect(text).toMatch(/^🧪 Тест \d\/9/)
})

it('lets a named test account in only where the caller allows it', async () => {
  vi.stubEnv('TEST_PAYER_TELEGRAM_IDS', '42')
  mocks.findUser.mockResolvedValue(null)
  expect(await mayTestReminders(ctx('private') as never, { testAccounts: true })).toBe(true)
  expect(await mayTestReminders(ctx('supergroup') as never, { testAccounts: true })).toBe(false)
  expect(await mayTestReminders(ctx('private') as never)).toBe(false)
  vi.unstubAllEnvs()
})
