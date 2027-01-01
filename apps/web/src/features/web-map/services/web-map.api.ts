import { api } from '@/services/api'

// ── Base ──────────────────────────────────────────────────────
export interface BaseEntity {
  id: string
  createdAt?: string
  updatedAt?: string
}

// ── Statuses ──────────────────────────────────────────────────
export type GoalStatus = 'active' | 'on_track' | 'behind' | 'completed'
export type MonthStatus = 'planned' | 'active' | 'done' | 'skipped'
export type WebMapStatus = 'draft' | 'active' | 'completed'

// ── Goal ──────────────────────────────────────────────────────
export interface WebMapGoal extends BaseEntity {
  order: number
  isMain: boolean
  sphere: string

  title: string
  description?: string | null
  actions: string[]
  factors?: string[]
  resources?: string[]
  constraints?: string[]
  solutions?: string[]
  scoreFrom?: number | null
  scoreTo?: number | null
  timeframeMonths?: number | null

  progress: number
  status: GoalStatus

  targetMonth?: number | null
}

export interface WebMapGraphNode {
  id: string
  label: string
  kind: 'center' | 'goal' | 'factor' | 'resource' | 'constraint' | 'solution'
  parentId?: string | null
  sphere?: string | null
  description?: string | null
}

export interface WebMapGraphEdge {
  id: string
  source: string
  target: string
  label?: string | null
}

export interface WebMapSeed {
  title: string
  scoreFrom: number
  scoreTo: number
  timeframeMonths: number
  factors: string[]
  resources: string[]
  constraints: string[]
  solutions: string[]
}

export interface WebMapSystemGoal {
  sphere: string
  title: string
  description: string
  actions: string[]
  factors: string[]
  resources: string[]
  constraints: string[]
  solutions: string[]
  scoreFrom?: number | null
  scoreTo?: number | null
  timeframeMonths?: number | null
}

export interface WebMapSystem {
  statement: string
  identityStatement: string
  mainGoalSphere?: string | null
  goals: WebMapSystemGoal[]
  graph: {
    nodes: WebMapGraphNode[]
    edges: WebMapGraphEdge[]
  }
  dailyCycle: {
    trackedNodeIds: string[]
    primaryNodeId?: string | null
    prompt: string
  }
  orchestrator: {
    constraints: string[]
    resources: string[]
    primaryConstraint?: string | null
    recommendedFocus: string
    behaviorTags: string[]
    stage: string
  }
  seed: WebMapSeed
}

// ── Month ─────────────────────────────────────────────────────
export interface MonthPlan extends BaseEntity {
  month: number
  year: number

  focus?: string | null

  actions: string[]
  goalIds: string[]

  status: MonthStatus

  aiAnalysis?: string | null

  doneActions: string[]
  missedActions: string[]

  // optional розширення (з бекенду може приходити)
  nextMonthRec?: string | null
  completedActions?: string[]
  skippedActions?: string[]
}

// ── WebMap ────────────────────────────────────────────────────
export interface WebMap extends BaseEntity {
  year: number

  identityStatement?: string | null
  mainGoalId?: string | null

  status: WebMapStatus

  goals: WebMapGoal[]
  historicalGoals?: Array<Pick<WebMapGoal, 'id' | 'title' | 'sphere'>>
  months: MonthPlan[]
  system?: WebMapSystem | null
}

// ── API Types ─────────────────────────────────────────────────
type GetWebMapResponse = {
  map: WebMap | null
}

type GenerateWebMapRequest = {
  wheelScores: Record<string, number>
}

type GenerateWebMapResponse = {
  map: WebMap
}

type UpdateGoalProgressRequest = {
  id: string
  progress: number
  status?: GoalStatus
}

type UpdateGoalProgressResponse = {
  goal: WebMapGoal
}

type CreateWebMapGoalRequest = {
  requestId: string
  title: string
  actions: string[]
}

type CreateWebMapGoalResponse = {
  goal: WebMapGoal
}

type SetPrimaryGoalResponse = {
  map: WebMap
}

type RunMonthlyAnalysisResponse = {
  monthPlan: MonthPlan | null
}

type ConfirmMonthPlanResponse = {
  monthPlan: MonthPlan
}

type GenerateMonthPlanAiDraftResponse = {
  draft: MonthPlanAiDraft
}

export type ConfirmMonthPlanInput = {
  year: number
  month: number
  goalId: string
  focus: string
  actions: string[]
}

export type GenerateMonthPlanAiDraftInput = Pick<ConfirmMonthPlanInput, 'year' | 'month' | 'goalId'> & { consent: boolean }

export type MonthPlanAiDraft = {
  goalId: string
  focus: string
  actions: string[]
}

type DailyQuestionResponse = {
  question: {
    question: string
    goalId: string
  } | null
}

// ── API ───────────────────────────────────────────────────────
export const webMapApi = api.injectEndpoints({
  endpoints: builder => ({
    sendCoachQuestion: builder.mutation<{ success: true }, { message: string; aiConsent: boolean; privacyConsent: true }>({
      query: body => ({ url: '/web-map/coach-question', method: 'POST', body }),
    }),
    getWebMap: builder.query<WebMap | null, void>({
      query: () => '/web-map',
      transformResponse: (response: GetWebMapResponse) => response.map,
      providesTags: ['WebMap'],
    }),

    generateWebMap: builder.mutation<WebMap, GenerateWebMapRequest>({
      query: body => ({
        url: '/web-map/generate',
        method: 'POST',
        body,
      }),
      transformResponse: (response: GenerateWebMapResponse) => response.map,
      invalidatesTags: ['WebMap'],
    }),

    updateGoalProgress: builder.mutation<WebMapGoal, UpdateGoalProgressRequest>({
      query: ({ id, ...body }) => ({
        url: `/web-map/goals/${id}`,
        method: 'PUT',
        body,
      }),
      transformResponse: (response: UpdateGoalProgressResponse) => response.goal,
      invalidatesTags: ['WebMap'],
    }),

    editWebMapGoal: builder.mutation<unknown, { id: string; title: string; description: string; actions: string[] }>({
      query: ({ id, ...body }) => ({ url: `/web-map/goals/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['WebMap'],
    }),
    deleteWebMapGoal: builder.mutation<{ success: boolean }, string>({
      query: id => ({ url: `/web-map/goals/${id}`, method: 'DELETE' }),
      invalidatesTags: ['WebMap'],
    }),

    createWebMapGoal: builder.mutation<WebMapGoal, CreateWebMapGoalRequest>({
      query: body => ({
        url: '/web-map/goals',
        method: 'POST',
        body,
      }),
      transformResponse: (response: CreateWebMapGoalResponse) => response.goal,
      invalidatesTags: ['WebMap'],
    }),

    setPrimaryGoal: builder.mutation<WebMap, { goalId: string }>({
      query: body => ({
        url: '/web-map/main-goal',
        method: 'PUT',
        body,
      }),
      transformResponse: (response: SetPrimaryGoalResponse) => response.map,
      invalidatesTags: ['WebMap'],
    }),

    runMonthlyAnalysis: builder.mutation<MonthPlan | null, void>({
      query: () => ({
        url: '/web-map/analysis',
        method: 'POST',
      }),
      transformResponse: (response: RunMonthlyAnalysisResponse) => response.monthPlan,
      invalidatesTags: ['WebMap'],
    }),

    confirmMonthPlan: builder.mutation<MonthPlan, ConfirmMonthPlanInput>({
      query: ({ year, month, ...body }) => ({
        url: `/web-map/month-plans/${year}/${month}`,
        method: 'PUT',
        body,
      }),
      transformResponse: (response: ConfirmMonthPlanResponse) => response.monthPlan,
      invalidatesTags: ['WebMap'],
    }),

    generateMonthPlanAiDraft: builder.mutation<MonthPlanAiDraft, GenerateMonthPlanAiDraftInput>({
      query: ({ year, month, goalId, consent }) => ({
        url: `/web-map/month-plans/${year}/${month}/ai-draft`,
        method: 'POST',
        body: { goalId, consent },
      }),
      transformResponse: (response: GenerateMonthPlanAiDraftResponse) => response.draft,
    }),

    getDailyQuestion: builder.query<DailyQuestionResponse['question'], void>({
      query: () => '/web-map/daily-question',
      transformResponse: (response: DailyQuestionResponse) => response.question,
      providesTags: ['WebMapDailyQuestion'],
    }),
  }),
})

export const {
  useSendCoachQuestionMutation,
  useGetWebMapQuery,
  useGenerateWebMapMutation,
  useUpdateGoalProgressMutation,
  useCreateWebMapGoalMutation,
  useEditWebMapGoalMutation,
  useDeleteWebMapGoalMutation,
  useSetPrimaryGoalMutation,
  useRunMonthlyAnalysisMutation,
  useConfirmMonthPlanMutation,
  useGenerateMonthPlanAiDraftMutation,
  useGetDailyQuestionQuery,
} = webMapApi
