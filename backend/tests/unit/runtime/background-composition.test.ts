import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const renderBlueprint = readFileSync(resolve(process.cwd(), 'render.yaml'), 'utf8')
const backendPackage = JSON.parse(readFileSync(resolve(process.cwd(), 'backend/package.json'), 'utf8')) as {
  scripts?: Record<string, string>
}
const rootPackage = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
  scripts?: Record<string, string>
}

describe('background runtime deployment composition', () => {
  it('keeps one background owner: the web service embeds it and no second worker is declared', () => {
    expect(renderBlueprint).toMatch(/name: starway-api[\s\S]*startCommand: cd backend && node dist\/src\/index\.js/)
    expect(renderBlueprint).toMatch(/key: EMBED_BACKGROUND_RUNTIME\s+value: "true"/)
    expect(renderBlueprint).not.toMatch(/type: worker/)
    expect(renderBlueprint).not.toContain('starway-background')
    // The standalone entrypoint stays available for a deliberate split, never alongside the embedded owner.
    expect(backendPackage.scripts?.['start:background']).toBe('node dist/src/background/index.js')
  })

  it('starts one process for the backend in local dev with the embedded background owner', () => {
    const dev = rootPackage.scripts?.dev ?? ''

    expect(dev).toContain('concurrently -k')
    expect(dev).toContain('EMBED_BACKGROUND_RUNTIME=true pnpm -s --dir backend dev')
    expect(dev).not.toContain('dev:background')
    expect(dev).toContain('backend,web')
  })
})
