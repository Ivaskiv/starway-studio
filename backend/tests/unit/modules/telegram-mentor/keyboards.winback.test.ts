import { describe, expect, it } from 'vitest'

import { trialExpiredKeyboard } from '../../../../src/modules/telegram-mentor/keyboards.ts'

describe('winback keyboard', () => {
  it('offers one payment entry and a quiet exit, without duplicates', () => {
    const buttons = trialExpiredKeyboard().reply_markup.inline_keyboard.flat()
    expect(buttons.map(button => ('callback_data' in button ? button.callback_data : button.text)))
      .toEqual(['open_paid_checkout', 'dismiss_task'])
    expect(buttons.map(button => button.text)).toEqual(['Повернути доступ', 'Не зараз'])
  })
})
