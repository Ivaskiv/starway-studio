import { openai } from '../../lib/openai.js'
import { cacheDel, cacheGet, cacheSet } from '../../lib/cache/index.js'
import { MODEL_FOR_TASK } from '../../lib/openaiModels.js'
import { stableHash } from '../../services/aiGuard.service.js'
import {
  STATIC_MORNING_QUESTION_KEYS,
  humanizeMorningQuestionKey,
  safeJsonParse,
  stripMarkdownFences,
  type GeneratedTask,
} from './helpers.js'

const MODEL = MODEL_FOR_TASK.morning_tasks

// A missing personalized result must never become a fabricated action.
export function buildFallbackTasks(
  _answers: Record<string, string>,
  _slotsAvailable: number,
  _carryOverTasks: Array<{ title: string; progressPercent: number | null; daysToComplete: number }> = [],
): GeneratedTask[] {
  return []
}

function buildPromptContext(input: {
  userName: string
  level?: number | null
  xp?: number | null
  streak?: number | null
  userGoal: string
  userState: string
  userPain: string
  webMapGoals?: string[]
  monthFocus?: string | null
  monthActions?: string[]
  weakSpheres: string[]
  existingTasks: Array<{
    title: string
    status: string
    durationDays: number
    createdAt: string
    dueAt: string | null
    completedAt: string | null
    progressPercent: number | null
  }>
  slotsAvailable: number
  answers: Record<string, string>
  carryOverTasks: Array<{
    title: string
    progressPercent: number | null
    daysToComplete: number
  }>
}) {
  const staticMorningAnswersText = STATIC_MORNING_QUESTION_KEYS.reduce<Record<string, string>>((acc, key) => {
    const value = input.answers[key]
    if (typeof value === 'string' && value.trim().length > 0) {
      acc[humanizeMorningQuestionKey(key)] = value.trim()
    }
    return acc
  }, {})

  return JSON.stringify({
    user_name: input.userName,
    user_goal: input.userGoal,
    user_state: input.userState,
    user_pain: input.userPain,
    web_map_goals: input.webMapGoals ?? [],
    month_focus: input.monthFocus ?? null,
    month_actions: input.monthActions ?? [],
    level: input.level ?? null,
    xp: input.xp ?? 0,
    streak: input.streak ?? 0,
    weak_spheres: input.weakSpheres,
    slots_available: input.slotsAvailable,
    existing_tasks: input.existingTasks,
    carry_over_tasks: input.carryOverTasks,
    static_morning_answers: staticMorningAnswersText,
  }, null, 2)
}

export async function clearUnusableTaskGeneration(input: Parameters<typeof generateTasksWithAi>[0]) {
  await cacheDel(`morning-output:v3:${stableHash(input)}`)
}

export async function generateTasksWithAi(input: {
  userName: string
  level?: number | null
  xp?: number | null
  streak?: number | null
  userGoal: string
  userState: string
  userPain: string
  webMapGoals?: string[]
  monthFocus?: string | null
  monthActions?: string[]
  weakSpheres: string[]
  existingTasks: Array<{
    title: string
    status: string
    durationDays: number
    createdAt: string
    dueAt: string | null
    completedAt: string | null
    progressPercent: number | null
  }>
  slotsAvailable: number
  answers: Record<string, string>
  carryOverTasks: Array<{
    title: string
    progressPercent: number | null
    daysToComplete: number
  }>
}) {
  const cacheKey = `morning-output:v3:${stableHash(input)}`
  const cached = await cacheGet<{ raw: string; tasks: GeneratedTask[] | null } | null>(cacheKey)
  if (cached) {
    return cached
  }

  const system = [
    'Ти — AI-ментор у Starway Studio. Генеруєш мікрозавдання після ранкової рефлексії.',
    '',
    'Вхідні дані містять static_morning_answers — 6 базових відповідей ранкової рефлексії.',
    'Це фундамент особистості і довгострокових намірів.',
    '',
    'Правила генерації:',
    'Використовуй власні цілі та підтверджений фокус місяця з WEB-карти разом із відповідями людини. Не вигадуй цілей або відсутніх даних.',
    '1. Кількість завдань: найчастіше 1, інколи 2. Не давай 3 завдання у звичайному денному циклі.',
    '   Якщо видно втому або перевантаження → не більше 1 завдання.',
    '   Якщо стан чіткий, є енергія і це справді доречно → максимум 2.',
    '   Якщо неможливо запропонувати конкретну персоналізовану дію, поверни tasks: []. Не заповнюй список шаблонами.',
    '2. Враховуй existing_tasks та carry_over_tasks; не створюй копію активного завдання і не перенось його як нове.',
    '   Пропонуй конкретні посильні дії з огляду на стан, а не переказ цілі чи фокусу.',
    '3. Кожне завдання: title (до 12 слів), insight (до 15 слів, конкретно),',
    '   steps: [] або 1–2 кроки (ніколи не 3), durationDays: ціле число від 1 до 7.',
    '   Обери тривалість відповідно до обсягу дії та стану користувача.',
    '4. Tone: прямо, по-дорослому, без мотиваційної води. Без знаків оклику.',
    '5. Мова: тільки українська. У текстах завдань не згадуй AI або ШІ.',
    '6. Відповідай тільки валідним JSON:',
    '   { "tasks": [{ "title": string, "insight": string, "steps": string[],',
    '     "sphere": string, "durationDays": number, "deadline": string | null,',
    '     "xpReward": number, "priority": "high" | "medium" | "low" }] }',
  ].join('\n')

  const userMessage = buildPromptContext(input)

  const completion = await openai.chat.completions.create({
    model: MODEL,
    temperature: 0.4,
    max_tokens: 900,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: `${userMessage}\n\nЗгенеруй не більше ${Math.min(input.slotsAvailable, 2)} задач.` },
    ],
  })

  const raw = completion.choices[0]?.message?.content ?? ''
  const parsed = safeJsonParse<{ tasks?: GeneratedTask[] }>(stripMarkdownFences(raw))

  const result = {
    raw,
    tasks: Array.isArray(parsed?.tasks) ? parsed.tasks : null,
  }
  if (result.tasks?.length) await cacheSet(cacheKey, result, 3600)
  return result
}
