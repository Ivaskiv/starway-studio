import PDFDocument from 'pdfkit'
import path from 'path'
import { fileURLToPath } from 'url'
import type { WheelPDFData, WheelScore } from './types.js'
import { FIRST_WHEEL_TEXT, formatChange, formatScore } from './insights.js'
import { WHEEL_SPHERES, isWheelSphereId, wheelSphereName } from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// ─────────────────────────────────────────────────────────
// Шрифти — TTF файли мають лежати в assets/fonts/
// Завантажити: https://fonts.google.com/specimen/Inter
// Скопіювати Inter-Regular.ttf і Inter-Bold.ttf в
// backend/src/assets/fonts/
// ─────────────────────────────────────────────────────────
const FONTS_DIR = path.resolve(__dirname, '../../assets/fonts')

const FONT = {
  regular: path.join(FONTS_DIR, 'Inter-Regular.ttf'),
  bold:    path.join(FONTS_DIR, 'Inter-Bold.ttf'),
  medium:  path.join(FONTS_DIR, 'Inter-Medium.ttf'),
}

// Fallback — якщо шрифт не знайдено, pdfkit кине error
// тому реєструємо один раз і використовуємо назви
const FONT_REG  = 'Inter-Regular'
const FONT_BOLD = 'Inter-Bold'
const FONT_MED  = 'Inter-Medium'

type PDFDoc = InstanceType<typeof PDFDocument>

// ─────────────────────────────────────────────────────────
// Кольори
// ─────────────────────────────────────────────────────────
const C = {
  bg:           '#0b0f1a',
  surface:      '#111827',
  border:       '#334155',
  accent:       '#4d7fe8',
  accentSoft:   '#dcaa48',
  white:        '#ffffff',
  muted:        '#9da5b9',
  dim:          '#9da5b9',
  textSec:      '#cbd5e1',
  tagRed:       '#7f1d1d',
  tagRedText:   '#fca5a5',
  tagGreen:     '#14532d',
  tagGreenText: '#86efac',
}

const pageW = 595 - 96
const pageH = 842 - 96

// ─────────────────────────────────────────────────────────
// Утиліти
// ─────────────────────────────────────────────────────────

function filledRect(doc: PDFDoc, x: number, y: number, w: number, h: number, color: string, r = 4) {
  doc.roundedRect(x, y, w, h, r).fill(color)
}

function line(doc: PDFDoc, x1: number, y1: number, x2: number, y2: number, color: string, w = 0.5) {
  doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(w).strokeColor(color).stroke()
}

function reg(doc: PDFDoc)  { doc.font(FONT_REG) }
function bold(doc: PDFDoc) { doc.font(FONT_BOLD) }
function med(doc: PDFDoc)  { doc.font(FONT_MED) }

function sectionTitle(doc: PDFDoc, text: string, y: number) {
  bold(doc)
  doc.fontSize(8).fillColor(C.accent).text(text.toUpperCase(), 48, y, { characterSpacing: 1.2 })
  line(doc, 48, y + 12, 48 + pageW, y + 12, C.border)
  return y + 18
}

function bodyText(doc: PDFDoc, text: string, x: number, y: number, w: number, size = 10, color = C.textSec) {
  reg(doc)
  doc.fontSize(size).fillColor(color).text(text, x, y, { width: w, lineGap: 1.5 })
}

function measureHeight(doc: PDFDoc, text: string, width: number, size: number) {
  reg(doc)
  doc.fontSize(size)
  return doc.heightOfString(text, { width, lineGap: 1.5 })
}

function measureWidth(doc: PDFDoc, text: string, size: number) {
  reg(doc)
  doc.fontSize(size)
  return doc.widthOfString(text)
}

function fillPageBackground(doc: PDFDoc) {
  doc.save()
  doc.rect(0, 0, doc.page.width, doc.page.height).fill(C.bg)
  doc.restore()
}

function labelForSphere(value: string) {
  return isWheelSphereId(value) ? wheelSphereName(value) : value
}

// ─────────────────────────────────────────────────────────
// HEADER
// ─────────────────────────────────────────────────────────

function drawHeader(doc: PDFDoc, data: WheelPDFData) {
  filledRect(doc, 0, 0, 595, 72, C.surface, 0)
  filledRect(doc, 0, 70, 595, 2, C.accent, 0)

  bold(doc)
  doc.fontSize(18).fillColor(C.accent).text('STARWAY', 48, 20)
  reg(doc)
  doc.fontSize(9).fillColor(C.muted).text('Колесо балансу · Персональний звіт', 48, 42)

  bold(doc)
  doc.fontSize(11).fillColor(C.white).text(data.userName, 350, 18, { width: 200, align: 'right' })

  const dateStr = new Date(data.createdAt).toLocaleString('uk-UA', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv',
  })
  reg(doc)
  doc.fontSize(9).fillColor(C.muted).text(dateStr, 350, 34, { width: 200, align: 'right' })
}

// ─────────────────────────────────────────────────────────
// STAT CARDS
// ─────────────────────────────────────────────────────────

function drawStatCards(doc: PDFDoc, scores: WheelScore[], y: number) {
  const values = scores.map(({ score }) => score)
  const total = scores.reduce((a, s) => a + s.score, 0)
  const avg   = (total / scores.length).toFixed(1)
  const cards = [
    { val: avg,                    lbl: 'Середній бал' },
    { val: `${total}/80`,          lbl: 'Загальний бал' },
    { val: `${formatScore(Math.min(...values))}/10`, lbl: 'Найнижча оцінка' },
    { val: `${formatScore(Math.max(...values))}/10`, lbl: 'Найвища оцінка' },
  ]
  const cw = (pageW - 12) / 4
  cards.forEach((c, i) => {
    const cx = 48 + i * (cw + 4)
    filledRect(doc, cx, y, cw, 48, C.surface, 6)
    bold(doc)
    doc.fontSize(14).fillColor(C.accent).text(c.val, cx + 6, y + 8, { width: cw - 12, align: 'center' })
    reg(doc)
    doc.fontSize(8).fillColor(C.muted).text(c.lbl, cx + 4, y + 28, { width: cw - 8, align: 'center' })
  })
  return y + 60
}

// ─────────────────────────────────────────────────────────
// SCORE BARS
// ─────────────────────────────────────────────────────────

function drawScoreBars(doc: PDFDoc, scores: WheelScore[], x: number, y: number, colW: number): number {
  let cy = y
  scores.forEach(s => {
    const label = labelForSphere(s.categoryId)
    const pct   = s.score / 10
    const barW  = colW - 100

    reg(doc)
    doc.fontSize(9).fillColor(C.textSec).text(label, x, cy, { width: 72 })

    filledRect(doc, x + 76, cy + 1, barW, 8, C.border, 3)

    if (pct > 0) {
      const fillColor = s.score >= 8 ? '#3cbe6e' : s.score <= 4 ? '#dc5c54' : s.score <= 5 ? C.accentSoft : C.accent
      filledRect(doc, x + 76, cy + 1, Math.max(4, barW * pct), 8, fillColor, 3)
    }

    bold(doc)
    doc.fontSize(9).fillColor(C.accent).text(`${s.score}`, x + 80 + barW, cy, { width: 20, align: 'right' })

    cy += 18
  })
  return cy
}

// ─────────────────────────────────────────────────────────
// RADAR
// ─────────────────────────────────────────────────────────

function drawRadar(doc: PDFDoc, scores: WheelScore[], cx: number, cy: number, r: number) {
  const n = scores.length
  const angleStep = (Math.PI * 2) / n
  const angle = (i: number) => i * angleStep - Math.PI / 2

  for (let layer = 1; layer <= 4; layer++) {
    doc.circle(cx, cy, (r / 4) * layer).lineWidth(0.5).strokeColor(C.border).stroke()
  }
  for (let i = 0; i < n; i++) {
    const ax = cx + Math.cos(angle(i)) * r
    const ay = cy + Math.sin(angle(i)) * r
    doc.moveTo(cx, cy).lineTo(ax, ay).lineWidth(0.5).strokeColor(C.border).stroke()
  }

  const pts = scores.map((s, i) => {
    const rr = (s.score / 10) * r
    return { x: cx + Math.cos(angle(i)) * rr, y: cy + Math.sin(angle(i)) * rr }
  })

  doc.save()
  doc.moveTo(pts[0].x, pts[0].y)
  pts.slice(1).forEach(p => doc.lineTo(p.x, p.y))
  doc.closePath().fillColor(C.accent).fillOpacity(0.22).fill()
  doc.restore()

  doc.moveTo(pts[0].x, pts[0].y)
  pts.slice(1).forEach(p => doc.lineTo(p.x, p.y))
  doc.closePath().lineWidth(1.8).strokeColor(C.accent).fillOpacity(0).stroke()

  pts.forEach(p => {
    doc.circle(p.x, p.y, 3).fillColor(C.accent).fillOpacity(1).fill()
  })

  scores.forEach((s, i) => {
    const a     = angle(i)
    const lx    = cx + Math.cos(a) * (r + 18)
    const ly    = cy + Math.sin(a) * (r + 18)
    const label = labelForSphere(s.categoryId)
    const align = Math.cos(a) > 0.2 ? 'left' : Math.cos(a) < -0.2 ? 'right' : 'center'
    reg(doc)
    doc.fontSize(7).fillColor(C.muted).text(label, lx - 24, ly - 5, { width: 48, align })
  })
}

// ─────────────────────────────────────────────────────────
// INSIGHT BLOCK
// ─────────────────────────────────────────────────────────

function insightBlock(doc: PDFDoc, label: string, text: string, x: number, y: number, w: number): number {
  const textH  = measureHeight(doc, text, w - 20, 10)
  const blockH = textH + 26

  filledRect(doc, x, y, w, blockH, C.surface, 5)
  bold(doc)
  doc.fontSize(7.5).fillColor(C.dim).text(label.toUpperCase(), x + 10, y + 7, { characterSpacing: 0.8 })
  bodyText(doc, text, x + 10, y + 18, w - 20, 10, C.textSec)

  return y + blockH + 6
}

// ─────────────────────────────────────────────────────────
// TAG PILL
// ─────────────────────────────────────────────────────────

function tagPill(doc: PDFDoc, text: string, x: number, y: number, type: 'red' | 'green') {
  const bg  = type === 'red' ? C.tagRed : C.tagGreen
  const col = type === 'red' ? C.tagRedText : C.tagGreenText
  const tw  = measureWidth(doc, text, 8) + 14
  filledRect(doc, x, y, tw, 14, bg, 3)
  reg(doc)
  doc.fontSize(8).fillColor(col).text(text, x + 7, y + 3)
  return tw + 6
}

// ─────────────────────────────────────────────────────────
// ACTION PLAN
// ─────────────────────────────────────────────────────────

function drawActionPlan(doc: PDFDoc, plan: NonNullable<WheelPDFData['insights']['actionPlan']>, x: number, y: number, w: number): number {
  let cy = y
  plan.forEach(item => {
    filledRect(doc, x, cy, 20, 14, C.accent, 3)
    bold(doc)
    doc.fontSize(7.5).fillColor(C.white).text(String(item.day), x + 2, cy + 3, { width: 16, align: 'center' })
    bodyText(doc, item.action, x + 26, cy + 1, w - 30, 9.5, C.textSec)
    cy += Math.max(16, measureHeight(doc, item.action, w - 30, 9.5) + 4)
  })
  return cy
}

// ─────────────────────────────────────────────────────────
// MISSIONS
// ─────────────────────────────────────────────────────────

function drawMissions(doc: PDFDoc, missions: NonNullable<WheelPDFData['insights']['adaptiveMissions']>, x: number, y: number, w: number): number {
  let cy = y
  missions.forEach(m => {
    const textH = measureHeight(doc, m.mission, w - 20, 10)
    const subH  = measureHeight(doc, m.rationale, w - 20, 8.5)
    const h     = textH + subH + 20

    filledRect(doc, x, cy, w, h, C.surface, 5)
    bold(doc)
    doc.fontSize(10).fillColor(C.white).text(m.mission, x + 10, cy + 7, { width: w - 20 })
    reg(doc)
    doc.fontSize(8.5).fillColor(C.muted).text(m.rationale, x + 10, cy + 7 + textH + 2, { width: w - 20 })

    cy += h + 6
  })
  return cy
}

// ─────────────────────────────────────────────────────────
// GAMIFICATION
// ─────────────────────────────────────────────────────────

function drawGamification(doc: PDFDoc, snap: WheelPDFData['gamification'], x: number, y: number, w: number): number {
  if (!snap) return y
  const items = [
    { lbl: 'BitMind', val: snap.bitMind.toString() },
    { lbl: 'MindXP',  val: snap.mindXP.toString() },
    { lbl: 'Gems',    val: snap.neuroGems.toString() },
    { lbl: 'Рівень',  val: `${snap.level} · ${snap.levelTitle}` },
    { lbl: 'Streak',  val: snap.currentStreakDays != null ? `${snap.currentStreakDays} дн` : '—' },
  ]
  const cw = (w - (items.length - 1) * 6) / items.length
  items.forEach((item, i) => {
    const cx = x + i * (cw + 6)
    filledRect(doc, cx, y, cw, 38, C.surface, 4)
    bold(doc)
    doc.fontSize(11).fillColor(C.accent).text(item.val, cx + 4, y + 6, { width: cw - 8, align: 'center' })
    reg(doc)
    doc.fontSize(7.5).fillColor(C.muted).text(item.lbl, cx + 4, y + 22, { width: cw - 8, align: 'center' })
  })
  return y + 50
}

// ─────────────────────────────────────────────────────────
// FOOTER
// ─────────────────────────────────────────────────────────

function drawFooter(doc: PDFDoc, pageNum: number) {
  const y = 842 - 28
  line(doc, 48, y, 547, y, C.border)
  reg(doc)
  doc.fontSize(8).fillColor(C.dim)
    .text('Starway Studio · Колесо балансу · Конфіденційно', 48, y + 6, { lineBreak: false })
  const pageLabel = `Сторінка ${pageNum}`
  doc.fontSize(8).fillColor(C.dim)
    .text(pageLabel, 48 + pageW - doc.widthOfString(pageLabel), y + 6, { lineBreak: false })
}

// ─────────────────────────────────────────────────────────
// MAIN EXPORT
// ─────────────────────────────────────────────────────────

export async function createWheelPDF(data: WheelPDFData): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    autoFirstPage: false,
    // Реєструємо шрифти один раз при ініціалізації документа
    bufferPages: true,
  })

  // ── Реєструємо TTF шрифти ──────────────────────────────
  doc.registerFont(FONT_REG,  FONT.regular)
  doc.registerFont(FONT_BOLD, FONT.bold)
  // Inter-Medium — якщо нема файлу, fallback на Regular
  try {
    doc.registerFont(FONT_MED, FONT.medium)
  } catch {
    doc.registerFont(FONT_MED, FONT.regular)
  }

  const buffers: Buffer[] = []
  doc.on('data', (chunk: Buffer) => buffers.push(chunk))
  const pdfPromise = new Promise<Buffer>(resolve =>
    doc.on('end', () => resolve(Buffer.concat(buffers)))
  )

  // ── Нормалізуємо scores ────────────────────────────────
  const orderedScores: WheelScore[] = WHEEL_SPHERES
    .flatMap(id => data.scores.filter(s => s.categoryId === id))
    .concat(data.scores.filter(s => !WHEEL_SPHERES.some(id => id === s.categoryId)))

  const scores    = orderedScores.length ? orderedScores : data.scores

  // All content shares one cursor.  The footer is outside this printable area.
  const contentTop = 90
  const contentBottom = 786
  let y = contentTop
  let pageNumber = 0
  const newPage = () => {
    if (pageNumber) drawFooter(doc, pageNumber)
    doc.addPage()
    fillPageBackground(doc)
    drawHeader(doc, data)
    pageNumber++
    y = contentTop
  }
  const ensure = (height: number) => {
    if (y + height > contentBottom) newPage()
  }
  const cardHeight = (value: string) => measureHeight(doc, value, pageW - 20, 10) + 32
  const heading = (title: string, firstHeight = 60) => {
    // Keep the heading with its first block, or with a first fragment if oversized.
    ensure(18 + (firstHeight <= contentBottom - contentTop - 18 ? firstHeight : 60))
    y = sectionTitle(doc, title, y)
  }
  const writeCard = (label: string, value: string) => {
    let remaining = value.trim()
    const wholeHeight = cardHeight(remaining)
    if (wholeHeight <= contentBottom - contentTop && y + wholeHeight > contentBottom) newPage()
    while (remaining) {
      ensure(54)
      const available = contentBottom - y - 32
      let low = 1
      let high = remaining.length
      let fit = 0
      while (low <= high) {
        const middle = Math.floor((low + high) / 2)
        if (measureHeight(doc, remaining.slice(0, middle), pageW - 20, 10) <= available) {
          fit = middle
          low = middle + 1
        } else high = middle - 1
      }
      if (!fit) { newPage(); continue }
      if (fit < remaining.length) {
        const boundary = remaining.slice(0, fit).search(/\s+\S*$/)
        if (boundary > 0) fit = boundary
      }
      const part = remaining.slice(0, fit).trim()
      y = insightBlock(doc, label, part, 48, y, pageW)
      remaining = remaining.slice(fit).trimStart()
    }
  }

  newPage()
  y = drawStatCards(doc, scores, y)
  y += 6

  heading('Оцінки по сферах · Радарна діаграма', 180)

  const leftW   = 235
  const radarCX = 48 + leftW + 120
  const radarCY = y + 80
  const radarR  = 68

  drawScoreBars(doc, scores, 48, y, leftW)
  drawRadar(doc, scores, radarCX, radarCY, radarR)

  y += Math.max(scores.length * 18 + 10, 180)

  const parts = data.insights.parts ?? []
  const partText = ({ text, question }: (typeof parts)[number]) => question ? `${text}\n\nПитання до себе: ${question}` : text
  heading('Аналіз балансу', cardHeight(parts.length ? partText(parts[0]) : data.insights.analysis || ' '))
  if (parts.length) for (const part of parts) writeCard(part.title, partText(part))
  else {
    if (data.insights.analysis) writeCard('Загальна картина', data.insights.analysis)
    if (data.insights.diagnosis) writeCard('Різниця між сферами', data.insights.diagnosis)
  }
  y += 4

  if (data.insights.comparison !== undefined) {
    const { comparison, focusSphere } = data.insights
    heading('Обраний фокус', cardHeight(' '))
    writeCard('Фокус', focusSphere ? `«${wheelSphereName(focusSphere)}»` : 'Фокус ще не обрано. Його можна обрати у застосунку під аналізом колеса.')
    y += 4
    if (!comparison) {
      heading('Порівняння', cardHeight(FIRST_WHEEL_TEXT))
      writeCard('Перше колесо', FIRST_WHEEL_TEXT)
    } else {
      const date = new Date(comparison.previousCreatedAt).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Kyiv' })
      heading(`Порівняння з колесом від ${date}`, comparison.rows.length * 16)
      for (const row of comparison.rows) {
        ensure(16)
        reg(doc)
        doc.fontSize(9.5).fillColor(C.textSec).text(wheelSphereName(row.categoryId), 48, y, { width: 150 })
        doc.text(`${row.before === null ? 'немає' : formatScore(row.before)} → ${row.after === null ? 'немає' : formatScore(row.after)}`, 210, y, { width: 120 })
        doc.fillColor(C.white).text(row.change === null ? 'не порівнюється' : formatChange(row.change), 340, y, { width: 150 })
        y += 16
      }
    }
    y += 4
  }

  const pp = data.insights.personalityProfile
  if (pp) {
    heading('Профіль особистості', cardHeight(pp.decisionStyle || ' '))
    writeCard('Стиль рішень', pp.decisionStyle)
    writeCard('Мотивація', pp.motivationType)
    writeCard('Реакція на стрес', pp.stressPattern)
    writeCard('Рушій розвитку', pp.growthDriver)
  }
  y += 4

  if (data.insights.trajectoryPrediction) {
    const tp = data.insights.trajectoryPrediction
    heading('Прогноз траєкторії', tp.predictionSummary ? cardHeight(tp.predictionSummary) : 45)
    if (tp.predictionSummary) writeCard('Прогноз', tp.predictionSummary)
    const tags = (label: string, values: string[], type: 'red' | 'green') => {
      if (!values.length) return
      ensure(45)
      bold(doc)
      doc.fontSize(8).fillColor(C.muted).text(label, 48, y, { characterSpacing: 0.8 })
      y += 14
      let x = 48
      for (const value of values) {
        const width = measureWidth(doc, value, 8) + 20
        if (width > pageW) {
          if (x !== 48) y += 20
          writeCard(label, value)
          x = 48
          continue
        }
        if (x + width > 48 + pageW) { y += 20; x = 48 }
        ensure(20)
        x += tagPill(doc, value, x, y, type)
      }
      if (x !== 48) y += 22
    }
    tags('ЗОНИ РИЗИКУ', tp.riskAreas.map(labelForSphere), 'red')
    tags('ПОТЕНЦІАЛ РОСТУ', tp.growthPotential.map(labelForSphere), 'green')
  }

  if (data.insights.actionPlan?.length) {
    heading('7-денний план дій', Math.max(16, measureHeight(doc, data.insights.actionPlan[0].action, pageW - 30, 9.5) + 4))
    for (const item of data.insights.actionPlan) {
      const height = Math.max(16, measureHeight(doc, item.action, pageW - 30, 9.5) + 4)
      if (height > contentBottom - contentTop) writeCard(`День ${item.day}`, item.action)
      else { ensure(height); y = drawActionPlan(doc, [item], 48, y, pageW) }
    }
  }
  y += 8

  if (data.insights.adaptiveMissions?.length) {
    const first = data.insights.adaptiveMissions[0]
    heading('Адаптивні місії', measureHeight(doc, first.mission, pageW - 20, 10) + measureHeight(doc, first.rationale, pageW - 20, 8.5) + 26)
    for (const mission of data.insights.adaptiveMissions) {
      const height = measureHeight(doc, mission.mission, pageW - 20, 10) + measureHeight(doc, mission.rationale, pageW - 20, 8.5) + 26
      if (height > contentBottom - contentTop) writeCard('Місія', `${mission.mission}\n${mission.rationale}`)
      else { ensure(height); y = drawMissions(doc, [mission], 48, y, pageW) }
    }
  }

  if (data.gamification) {
    heading('Прогрес та нагороди', 50)
    y = drawGamification(doc, data.gamification, 48, y, pageW)
  }

  drawFooter(doc, pageNumber)
  doc.end()
  return pdfPromise
}
