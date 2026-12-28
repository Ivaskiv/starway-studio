import { api } from '@/services/api'
import type { CoachSettableStatus, FeedbackCategoryCode } from '../content/feedback.content'

export interface SubmitAppFeedbackRequest {
  rating: number
  category: FeedbackCategoryCode
  text?: string
  screen?: string
  source?: 'MINI_APP' | 'TELEGRAM' | 'WEB'
}

export interface FeedbackSummary {
  days: number
  total: number
  needsAttention: number
  average: number | null
  byRating: Record<string, number>
  byCategory: Record<string, number>
  recent: Array<{
    id: string
    rating: number
    category: string
    text: string | null
    screen: string | null
    status: string
    createdAt: string
    author: string
  }>
}

export const appFeedbackApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getFeedbackSummary: builder.query<FeedbackSummary, number>({
      query: (days) => ({ url: '/feedback/summary', params: { days } }),
    }),
    setFeedbackStatus: builder.mutation<{ success: boolean; status: CoachSettableStatus }, { id: string; status: CoachSettableStatus }>({
      query: ({ id, status }) => ({ url: `/feedback/${id}/status`, method: 'PATCH', body: { status } }),
      async onQueryStarted({ id, status }, { dispatch, queryFulfilled, getState }) {
        // Optimistic: every cached summary shows the new status at once; rolled back if the server refuses.
        const patches = appFeedbackApi.util.selectCachedArgsForQuery(getState(), 'getFeedbackSummary').map((days) =>
          dispatch(
            appFeedbackApi.util.updateQueryData('getFeedbackSummary', days, (draft) => {
              const row = draft.recent.find((item) => item.id === id)
              if (!row) return
              const wasUnhandled = row.status === 'NEW' || row.status === 'NOTIFIED'
              row.status = status
              if (wasUnhandled && row.rating <= 2 && draft.needsAttention > 0) draft.needsAttention -= 1
            }),
          ),
        )
        try {
          await queryFulfilled
        } catch {
          patches.forEach((patch) => patch.undo())
        }
      },
    }),
    submitAppFeedback: builder.mutation<{ success: boolean; id: string }, SubmitAppFeedbackRequest>({
      query: (body) => ({ url: '/feedback', method: 'POST', body }),
    }),
  }),
})

export const { useGetFeedbackSummaryQuery, useSetFeedbackStatusMutation, useSubmitAppFeedbackMutation } = appFeedbackApi
