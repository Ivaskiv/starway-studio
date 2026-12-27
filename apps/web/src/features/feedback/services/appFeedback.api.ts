import { api } from '@/services/api'
import type { FeedbackCategoryCode } from '../content/feedback.content'

export interface SubmitAppFeedbackRequest {
  rating: number
  category: FeedbackCategoryCode
  text?: string
  screen?: string
  source?: 'MINI_APP' | 'TELEGRAM' | 'WEB'
}

export const appFeedbackApi = api.injectEndpoints({
  endpoints: (builder) => ({
    submitAppFeedback: builder.mutation<{ success: boolean; id: string }, SubmitAppFeedbackRequest>({
      query: (body) => ({ url: '/feedback', method: 'POST', body }),
    }),
  }),
})

export const { useSubmitAppFeedbackMutation } = appFeedbackApi
