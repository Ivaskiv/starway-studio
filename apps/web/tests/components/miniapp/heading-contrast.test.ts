// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve(process.cwd(), 'src/styles/components/miniapp.scss'), 'utf8')
const selector = source.match(/(:root:not\(\[data-ui-theme='light'\]\)[\s\S]*?)\s*\{\s*color: #93c5fd;/)?.[1]

function luminance(hex: string) {
  const values = hex.match(/[\da-f]{2}/gi)!.map(part => {
    const value = parseInt(part, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722
}

describe('dark Mini App eyebrow contrast', () => {
  it('meets normal text contrast against representative dark surfaces', () => {
    for (const background of ['#07111f', '#0b0f1a', '#0c2037']) {
      expect((luminance('#93c5fd') + 0.05) / (luminance(background) + 0.05)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('targets legacy heading labels in the dark Mini App, not controls or light web', () => {
    expect(selector).toBeTruthy()
    document.documentElement.removeAttribute('data-ui-theme')
    document.body.innerHTML = '<div id="root"><div class="miniapp-page-shell"><p class="uppercase text-white/35">Календар</p><p class="uppercase text-[var(--accent-soft)]">Карта</p><button class="uppercase text-white/35">Дія</button><button disabled><p class="uppercase text-white/35">Вимкнено</p></button></div></div><div><p class="uppercase text-white/40">Модальне вікно</p></div><p class="uppercase text-white/35">Веб</p>'
    const matches = [...document.querySelectorAll(selector!)].map(item => item.textContent)
    expect(matches).toEqual(['Календар', 'Карта', 'Модальне вікно'])
    document.documentElement.setAttribute('data-ui-theme', 'light')
    expect(document.querySelectorAll(selector!)).toHaveLength(0)
    document.documentElement.removeAttribute('data-ui-theme')
    document.querySelector('.miniapp-page-shell')!.remove()
    expect(document.querySelectorAll(selector!)).toHaveLength(0)
  })
})
