import { describe, expect, it } from 'vitest'

import { DEFAULT_QUESTION_SET } from '../../../../src/modules/telegram-mentor/types.js'

describe('default morning questions', () => {
  it('uses the client wording for questions 1, 2 and 6 and keeps 3-5', () => {
    const texts = DEFAULT_QUESTION_SET.morning.map(question => question.text)
    expect(texts).toEqual([
      'З якими думками я сьогодні прокинулась?',
      'Які мої найсильніші якості?',
      'Мої 10 цілей на рік',
      'На яку одну ціль я фокусуюсь сьогодні?',
      'Який мій стан сьогодні?',
      'Якою я обираю бути сьогодні, щоб наблизитися до бажаного життя?',
    ])
  })
})
