import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('guide tour in developer (coach) mode', () => {
  it('mounts the tour for every nav variant but auto-opens it only for the user', () => {
    const layout = read('components/miniapp/MiniAppLayout.tsx')
    expect(layout).toContain("<GuideTour autoOpen={navVariant === 'user'} resolveRoute={resolveGuideRoute} />")
  })

  it('offers a manual tour button next to the USER/COACH switch', () => {
    const route = read('features/zoom/routes/MiniAppCalendarRoute.tsx')
    expect(route).toContain('onClick={requestGuideTour}')
    expect(route).toContain('TOUR_TEXT.devButton')
  })
})
