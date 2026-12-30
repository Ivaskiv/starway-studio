import { api } from '@/services/api'

export type GuideState = 'OFFERED' | 'OPEN' | 'DISMISSED' | 'DONE'

export interface GuideProgressItem {
  excursion: string
  state: GuideState
  step: number
  closedAt: string | null
}

export const guideApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getGuideProgress: builder.query<{ items: GuideProgressItem[] }, void>({
      query: () => ({ url: '/guide/progress' }),
      providesTags: ['GuideProgress'],
    }),
    saveGuideProgress: builder.mutation<GuideProgressItem, { excursion: string; state: GuideState; step?: number }>({
      query: ({ excursion, ...body }) => ({ url: `/guide/progress/${excursion}`, method: 'PUT', body }),
      invalidatesTags: ['GuideProgress'],
    }),
  }),
})

export const { useGetGuideProgressQuery, useSaveGuideProgressMutation } = guideApi
