import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const backend = resolve(import.meta.dirname, '../../../..')

describe('Wheel PDF production build', () => {
  it('ships the report fonts next to the compiled code', () => {
    const { scripts } = JSON.parse(readFileSync(resolve(backend, 'package.json'), 'utf8')) as { scripts: { build: string } }
    expect(scripts.build).toContain('node scripts/copy-assets.mjs')
    expect(existsSync(resolve(backend, 'scripts/copy-assets.mjs'))).toBe(true)
    for (const font of ['Regular', 'Medium', 'Bold']) expect(existsSync(resolve(backend, `src/assets/fonts/Inter-${font}.ttf`))).toBe(true)
  })
})
