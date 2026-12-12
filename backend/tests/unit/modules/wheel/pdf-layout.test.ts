import { describe, expect, it } from 'vitest'
import { createWheelPDF } from '../../../../src/modules/wheel/pdf.js'
import { WHEEL_SPHERES, type WheelPDFData } from '../../../../src/modules/wheel/types.js'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const report: WheelPDFData = {
  userName: 'Test', createdAt: '2026-01-01T12:00:00Z',
  scores: WHEEL_SPHERES.map(categoryId => ({ categoryId, score: 6 })),
  weakestSphere: 'finance', focusSphere: 'career',
  insights: {
    analysis: 'Analysis', diagnosis: 'Diagnosis',
    personalityProfile: { decisionStyle: 'Decision', motivationType: 'Motivation', stressPattern: 'Stress', growthDriver: 'Growth' },
    trajectoryPrediction: { predictionSummary: 'Prediction', riskAreas: ['Risk'], growthPotential: ['Growth'] },
    actionPlan: [{ day: 1, action: 'Action' }], adaptiveMissions: [{ mission: 'Mission', rationale: 'Reason' }],
  },
}

describe('Wheel PDF layout', () => {
  it('flows short sections without fixed section pages', async () => {
    const pdf = await createWheelPDF(report)
    const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []
    expect(pages.length).toBeLessThan(3)
  })
  it('preserves long analysis, section order and all sphere scores across page boundaries', async () => {
    const description = Array.from({ length: 1500 }, (_, i) => `Analysis${i}`).join(' ')
    const pdf = await createWheelPDF({ ...report, scores: report.scores.map((score, i) => ({ ...score, score: i })), gamification: { bitMind: 1, mindXP: 2, neuroGems: 3, level: 4, levelTitle: 'Level', xpToNextLevel: 10, currentStreakDays: 5, streak: {} }, insights: { ...report.insights, analysis: description, actionPlan: [{ day: 1, action: `${'Action '.repeat(1000)}ActionEnd` }], adaptiveMissions: [{ mission: 'Mission', rationale: `${'Reason '.repeat(1000)}ReasonEnd` }] } })
    const require = createRequire(resolve(process.cwd(), 'apps/web/package.json'))
    const pdfjs = await import(/* @vite-ignore */ pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)
    const document = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true }).promise
    const pages: string[] = []
    for (let i = 1; i <= document.numPages; i++) {
      const content = await (await document.getPage(i)).getTextContent()
      pages.push(content.items.map((item: { str?: string }) => item.str ?? '').join(' '))
      if (i === 1) {
        const scores = content.items.filter((item: any) => /^\d$/.test(item.str?.trim()) && item.transform[4] > 260 && item.transform[4] < 300 && item.transform[5] > 500 && item.transform[5] < 690)
        expect(scores.map((item: any) => item.str.trim())).toEqual(['0', '1', '2', '3', '4', '5', '6', '7'])
      }
      const body = content.items.filter((item: any) => item.str?.trim() && item.transform[5] > 50 && item.transform[5] < 752)
      for (let a = 0; a < body.length; a++) for (let b = a + 1; b < body.length; b++) {
        const left = body[a], right = body[b]
        const xOverlap = Math.min(left.transform[4] + left.width, right.transform[4] + right.width) - Math.max(left.transform[4], right.transform[4])
        const yOverlap = Math.min(left.transform[5] + left.height, right.transform[5] + right.height) - Math.max(left.transform[5], right.transform[5])
        expect(xOverlap <= 0.5 || yOverlap <= 0.5).toBe(true)
      }
    }
    expect(document.numPages).toBeGreaterThan(1)
    for (const page of pages) { expect(page).toMatch(/STARWAY/); expect(page.length).toBeGreaterThan(100) }
    const text = pages.join(' ')
    expect(text).toContain('Analysis0')
    expect(text).toContain('Analysis1499')
    expect(text.indexOf('Analysis1499')).toBeLessThan(text.indexOf('Decision'))
    expect(text.indexOf('Decision')).toBeLessThan(text.indexOf('Prediction'))
    expect(text.indexOf('Prediction')).toBeLessThan(text.indexOf('Action'))
    expect(text.indexOf('Action')).toBeLessThan(text.indexOf('Mission'))
    for (const name of ['Decision', 'Motivation', 'Stress', 'Growth', 'Prediction', 'ActionEnd', 'Mission', 'ReasonEnd', 'BitMind', 'MindXP']) expect(text).toContain(name)
    await document.destroy()
  })
})
