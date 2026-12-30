import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { GUIDE_NAME, TOUR_TEXT } from '@/features/guide/content/tourContent'

const read = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('guide mode in the Mini App assistant', () => {
  it('greets in the guide voice with the single guide name', () => {
    expect(TOUR_TEXT.assistantGreeting).toContain(GUIDE_NAME)
    expect(read('features/social/hooks/useMiniAppMentorChat.ts')).toContain('TOUR_TEXT.assistantGreeting')
  })

  it('offers a «Що тут є» chip that opens the existing tour', () => {
    const section = read('features/social/components/MiniAppMentorSection.tsx')
    expect(section).toContain('onClick={requestGuideTour}')
    expect(section).toContain('TOUR_TEXT.assistantChip')
  })
})
