import { api } from '@/services/api'
import type { FeedbackCategoryCode } from '../content/feedback.content'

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
  average: number | null
  byRating: Record<string, number>
  byCategory: Record<string, number>
  recent: Array<{
    id: string
    rating: number
    category: string
    text: string | null
    screen: string | null
    createdAt: string
    author: string
  }>
}

export const appFeedbackApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getFeedbackSummary: builder.query<FeedbackSummary, number>({
      query: (days) => ({ url: '/feedback/summary', params: { days } }),
    }),
    submitAppFeedback: builder.mutation<{ success: boolean; id: string }, SubmitAppFeedbackRequest>({
      query: (body) => ({ url: '/feedback', method: 'POST', body }),
    }),
  }),
})

export const { useGetFeedbackSummaryQuery, useSubmitAppFeedbackMutation } = appFeedbackApi
