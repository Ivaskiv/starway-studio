import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import VegaMark from '@/features/guide/VegaMark'

const read = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('VegaMark', () => {
  it('draws the sky background only at sizes where it stays readable', () => {
    expect(renderToStaticMarkup(<VegaMark size={48} />)).toContain('r="31"')
    expect(renderToStaticMarkup(<VegaMark size={24} />)).not.toContain('r="31"')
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
