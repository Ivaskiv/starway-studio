import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import VegaMark from '@/features/guide/VegaMark'

const read = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('VegaMark', () => {
  it('has no background disc or border, and drops the fine rays at small sizes', () => {
    const large = renderToStaticMarkup(<VegaMark size={48} />)
    const small = renderToStaticMarkup(<VegaMark size={24} />)
    for (const markup of [large, small]) {
      expect(markup).not.toContain('stroke="#2')
      expect(markup).not.toContain('#040a14')
    }
    expect(large).toContain('<line ')
    expect(small).not.toContain('<line ')
  })

  it('is the single face of the assistant, tour and bubble', () => {
    for (const file of [
      'features/social/components/MiniAppMentorSection.tsx',
      'features/assistant/components/AssistantBubble.tsx',
      'features/assistant/components/AvaAssistant.tsx',
      'features/guide/GuideTour.tsx',
    ]) {
      expect(read(file)).toContain('VegaMark')
    }
  })

  it('offers voice only through the guide speech hook', () => {
    expect(read('features/guide/GuideTour.tsx')).toContain('canSpeak')
  })
})
