import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ edit: vi.fn(), update: vi.fn(), findNotification: vi.fn(), findTask: vi.fn() }))
vi.mock('@/db/client.js', () => ({ prisma: {
  notification: { findFirst: mocks.findNotification, update: mocks.update },
  microTask: { findFirst: mocks.findTask },
  user: { findUnique: vi.fn().mockResolvedValue({ telegramChatId: '42', telegramUserId: '42', telegramLinks: [] }) },
} }))
vi.mock('@/lib/telegram.js', () => ({ bot: { telegram: { editMessageText: mocks.edit } } }))

import { buildMorningMessage, getRhythmSavedText, pickCoachPhrase, type MorningFacts } from '@/lib/notifications/morningMessage.content.ts'
import { decideMorning, recordMorningInChat } from '@/services/notifications/morning.ts'
import { replacePreviousReminders } from '@/services/notifications/domain/reminderReplacement.ts'

const facts: MorningFacts = {
  name: 'Ірина', day: '2027-01-04', isFirst: false, askRhythm: false, practice: null,
  yesterday: null, nextStep: null, point: { key: 'goal', title: 'ЦІЛЬ' }, goal: null,
}
const day = (value: string) => new Date(`${value}T12:00:00.000Z`)

beforeEach(() => vi.clearAllMocks())

describe('morning message', () => {
  it.each([
    [{ yesterday: { win: 'Сказала «ні»', tasksDone: 2, tasksTotal: 3 }, nextStep: 'Дзвінок' }, 'Ірина, вчора є що записати в плюс', 'Продовжити'],
    [{ yesterday: { win: null, tasksDone: 0, tasksTotal: 3 }, nextStep: 'Дзвінок' }, 'Ірина, твій план збережено', 'Обрати крок на сьогодні'],
    [{ nextStep: 'Стара дія' }, 'Ірина, продовжимо звідти, де зупинились', 'Продовжити'],
    [{ practice: { time: '19:00', question: null } }, 'Ірина, сьогодні практика', 'Підготуватись до практики'],
    [{ isFirst: true }, 'Ірина, це твій перший ранок у Starway', 'Почати ранок'],
    [{ askRhythm: true }, 'Ірина, підберемо зручний ритм?', null],
  ])('picks the scenario from stored facts %#', (patch, title, button) => {
    expect(buildMorningMessage({ ...facts, ...patch })).toMatchObject({ title, button })
  })

  it('never shows zeros, reproach or a missing name', () => {
    const message = buildMorningMessage({ ...facts, name: null, yesterday: { win: null, tasksDone: 0, tasksTotal: 3 }, nextStep: 'A <b> & B' })
    expect(message.title).toBe('Твій план збережено')
    expect(message.html).toContain('A &lt;b&gt; &amp; B')
    expect(message.html).not.toMatch(/0 з|null|undefined|пропусти|Одна хвилина|Не сьогодні/)
  })

  it('does not repeat a phrase for ten days in a row', () => {
    const phrases = Array.from({ length: 10 }, (_, index) => pickCoachPhrase(`2027-01-${String(index + 1).padStart(2, '0')}`, 'goal'))
    expect(new Set(phrases).size).toBe(10)
  })
})

describe('morning rhythm', () => {
  const silent = ['2027-01-03', '2027-01-02', '2027-01-01'].map(day)
  const base = { today: day('2027-01-04'), rhythm: null, activeRecently: false, recentMornings: silent }

  it('asks once after three silent mornings, then writes weekly', () => {
    expect(decideMorning(base)).toBe('ask')
    expect(decideMorning({ ...base, recentMornings: silent.slice(0, 2) })).toBe('send')
    expect(decideMorning({ ...base, activeRecently: true })).toBe('send')
    const asked = { mode: 'asked' as const, changedOn: '2027-01-04' }
    expect(decideMorning({ ...base, today: day('2027-01-05'), rhythm: asked, recentMornings: [day('2027-01-04')] })).toBe('skip')
    expect(decideMorning({ ...base, today: day('2027-01-11'), rhythm: asked, recentMornings: [day('2027-01-04')] })).toBe('send')
  })

  it('respects the chosen rhythm', () => {
    expect(decideMorning({ ...base, today: day('2027-01-09'), rhythm: { mode: 'weekdays', changedOn: '2027-01-04' } })).toBe('skip')
    expect(decideMorning({ ...base, today: day('2027-01-08'), rhythm: { mode: 'pause', changedOn: '2027-01-04' } })).toBe('skip')
    expect(decideMorning({ ...base, today: day('2027-01-11'), rhythm: { mode: 'pause', changedOn: '2027-01-04' } })).toBe('send')
    expect(getRhythmSavedText('pause', day('2027-01-04'))).toBe('Пауза до 11 січня. Контекст збережено')
  })
})

describe('diary line', () => {
  it('rewrites the delivered morning message and protects it from later cleanup', async () => {
    mocks.findNotification.mockResolvedValue({ id: 'n1', data: { telegramMessageIds: ['7'] } })
    mocks.findTask.mockResolvedValue(null)
    await recordMorningInChat('user', day('2027-01-04'), 'спокійною')
    expect(mocks.edit).toHaveBeenCalledWith('42', 7, undefined, '<b>Ранок записано</b>\n\nФокус: «спокійною»', expect.objectContaining({ reply_markup: { inline_keyboard: [] } }))

    const removeMessage = vi.fn()
    await replacePreviousReminders({
      findCandidates: async () => [{ id: 'n1', data: mocks.update.mock.calls[0]![0].data.data }], removeMessage, markSuperseded: vi.fn(),
    }, { userId: 'user', currentNotificationId: 'n2' })
    expect(removeMessage).not.toHaveBeenCalled()
  })
})
