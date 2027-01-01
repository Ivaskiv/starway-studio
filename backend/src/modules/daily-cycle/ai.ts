import type { AssistantMemory } from '@starway/db/prisma-client'

import { prisma } from '../../db/client.js'
import { openai } from '../../lib/openai.js'
import { MODEL_FOR_TASK } from '../../lib/openaiModels.js'
import type { DailyEntryForAi, DayAnalysisResult } from './types.js'
import { stableHash } from '../../services/aiGuard.service.js'
import { runRegisteredAiTask } from '../../services/aiTaskRunner.service.js'
import { buildFallbackDayAnalysis } from './analysis.fallback.js'

type DailyAnalysisContext = Omit<DailyEntryForAi, 'tasks'> & {
  tasks: Array<DailyEntryForAi['tasks'][number] & { status?: string; result?: string }>
  goalsProgress?: Array<{ title: string; progress: number; status: string }>
}

function trimText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeLevel(value: unknown): 'high' | 'medium' | 'low' {
  return value === 'high' || value === 'medium' || value === 'low' ? value : 'medium'
}

function normalizeStringList(value: unknown, maxItems: number) {
  if (!Array.isArray(value)) return []
  return value
    .map(item => trimText(item))
    .filter(Boolean)
    .slice(0, maxItems)
}

export function buildDayAnalysisPrompt(data: DailyAnalysisContext): string {
  const completedTasks = data.tasks.filter(task => task.completed).length
  const totalTasks = data.tasks.length

  return `Ти — AI-ментор Starway. Аналізуй день конкретно і чесно.
Тон: прямий і теплий, як розумний друг. Не терапевт. Не мотиватор.
Мова: українська. Звертання: "ти". Без кліше і загальних фраз.
Не згадуй AI або ШІ та не стверджуй, що коуч особисто прочитала чи перевірила аналіз.

МЕТОДОЛОГІЯ ABSYSTEM:
Аналізуй зв'язок: стан → ціль → вибір → рішення → дії.
На основі наданих даних визнач, на якому етапі могла виникнути перешкода.
Відрізняй факти від припущень. Якщо даних недостатньо, прямо зазнач це.
Не вигадуй діагнози, стани, цілі, причини поведінки, результати чи відсутні відповіді.
Не називай невиконання причиною чи невдачею без підтвердження. Вказуй фактичні статуси дій.
Названі користувачем перешкоди подавай як факти, а обґрунтовані припущення про закономірності чітко позначай як припущення.
Не заповнюй поля вигаданим змістом: якщо даних недостатньо, пропусти висновок або зрозуміло зазнач нестачу даних.
Порівнюй ранковий і вечірній стан лише тоді, коли обидва описані.
Враховуй перемогу дня, реальні статуси завдань, перешкоди та доступний прогрес цілей.
Пов'язуй наступну конкретну дію з наявною ціллю або фокусом, якщо такий зв'язок підтверджено.

ДАНІ ДНЯ (${data.date}):
ВІДПОВІДІ РАНКУ: ${JSON.stringify(data.morning)}
ВІДПОВІДІ ВЕЧОРА: ${JSON.stringify(data.evening)}
РАНОК — ідентичність: ${data.morning.identity ?? '—'}
РАНОК — стан: ${data.morning.state ?? '—'}
РАНОК — фокус: ${data.morning.focus ?? '—'}
РАНОК — гідність: ${data.morning.worthy ?? '—'}
ВЕЧІР — перемога: ${data.evening.win ?? '—'}
ВЕЧІР — що наповнило: ${data.evening.energy_in ?? '—'}
ВЕЧІР — де злила: ${data.evening.energy_out ?? '—'}
ВЕЧІР — патерн: ${data.evening.program ?? '—'}
ВЕЧІР — з якої точки діяла: ${data.evening.power_source ?? '—'}
МІКРОЗАВДАННЯ: ${completedTasks}/${totalTasks} виконано
ДЕТАЛІ МІКРОЗАВДАНЬ: ${JSON.stringify(data.tasks)}
ПРОГРЕС ЦІЛЕЙ: ${JSON.stringify(data.goalsProgress ?? [])}

Поверни ТІЛЬКИ валідний JSON без markdown і без пояснень:
{
  "energy_level": "high"|"medium"|"low",
  "focus_level": "high"|"medium"|"low",
  "drain_level": "high"|"medium"|"low",
  "main_insight": "1-2 речення конкретно що відбулось — без загальних слів",
  "state_comparison": "порівняння ранкового і вечірнього стану лише за наявності обох; інакше порожній рядок",
  "goals_actions": "дії та їх фактичні статуси; зв'язок із ціллю або фокусом лише якщо підтверджено; якщо дій немає — порожній рядок",
  "obstacle_analysis": "названі перешкоди як факти та окремо позначені обґрунтовані припущення; якщо даних недостатньо — порожній рядок",
  "decision_chain": "доступні ланки стан → ціль → вибір → рішення → дії; можливу точку труднощів зазнач лише якщо вона випливає з відповідей; не вигадуй відсутні ланки",
  "what_worked": ["до 3 коротких конкретних результатів і перемога дня, якщо названі"],
  "active_pattern": {
    "title": "назва патерну як є",
    "description": "що це + один маленький наступний крок"
  },
  "energy_drain_summary": "1 речення конкретно",
  "drain_chips": ["до 2 чіпів"],
  "tomorrow": [
    "до 3 конкретних посильних дій, лише якщо їх можна обґрунтувати даними; інакше порожній масив"
  ]
}`
}

function normalizeDayAnalysisResult(value: unknown): DayAnalysisResult {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : {}

  const activePattern =
    record.active_pattern && typeof record.active_pattern === 'object' && !Array.isArray(record.active_pattern)
      ? record.active_pattern as Record<string, unknown>
      : {}

  const fallbackInsight = trimText(record.main_insight)

  return {
    energy_level: normalizeLevel(record.energy_level),
    focus_level: normalizeLevel(record.focus_level),
    drain_level: normalizeLevel(record.drain_level),
    main_insight: fallbackInsight,
    state_comparison: trimText(record.state_comparison),
    goals_actions: trimText(record.goals_actions),
    obstacle_analysis: trimText(record.obstacle_analysis),
    decision_chain: trimText(record.decision_chain),
    what_worked: normalizeStringList(record.what_worked, 3),
    active_pattern: {
      title: trimText(activePattern.title),
      description: trimText(activePattern.description),
    },
    energy_drain_summary: trimText(record.energy_drain_summary),
    drain_chips: normalizeStringList(record.drain_chips, 2),
    tomorrow: normalizeStringList(record.tomorrow, 3),
  }
}

export async function generateDailyAiAnalysis(entry: DailyAnalysisContext, userId?: string) {
  const prompt = buildDayAnalysisPrompt(entry)

  try {
    const generated = await runRegisteredAiTask(
      'daily_analysis',
      {
        userId: userId ?? stableHash(entry).slice(0, 16),
        source: 'daily-analysis',
        label: 'daily-analysis',
        payloadHash: stableHash({ userId, entry }),
        payload: {
          entryHash: stableHash(entry),
          userIdPresent: Boolean(userId),
          date: entry.date,
        },
      },
      async () => {
        const completion = await openai.chat.completions.create({
          model: MODEL_FOR_TASK.evening_analysis,
          temperature: 0.4,
          max_tokens: 900,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
        })

        const raw = completion.choices[0]?.message?.content ?? '{}'
        let parsed: unknown

        try {
          parsed = JSON.parse(raw.replace(/```json|```/g, '').trim())
        } catch {
          parsed = {
            main_insight: trimText(raw),
            tomorrow: [],
          }
        }

        const analysis = normalizeDayAnalysisResult(parsed)
        // An evening without a morning plan has nothing to carry over: an empty list for tomorrow is a valid report.
        if (!analysis.main_insight) {
          throw new Error('daily_analysis_invalid_result')
        }
        return analysis
      },
      () => null,
    )
    // The user always gets a report: when generation is unavailable, show the rule-based one.
    return generated ?? buildFallbackDayAnalysis(entry)
  } catch (error) {
    console.error('generateDailyAiAnalysis error:', error)
    return buildFallbackDayAnalysis(entry)
  }
}

export async function saveMemory(
  userId: string,
  type: string,
  content: string,
): Promise<AssistantMemory> {
  return prisma.assistantMemory.create({
    data: { userId, type, content },
  })
}
