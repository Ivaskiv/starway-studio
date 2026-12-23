import type { MicroTask } from '../types/types'
import { api } from '@/services/api'

export type MicroTaskResponse = {
  id: string
  microTaskId: string
  userId: string
  reflection: string
  completed: boolean
  allowAnalysis: boolean
}

export const microTaskApi = api.injectEndpoints({
  endpoints: builder => ({
    getMicroTasks: builder.query<MicroTask[], void>({
      query: () => '/mentor/micro-tasks',
      providesTags: ['MicroTasks'],
    }),
    getMicroTaskResponses: builder.query<MicroTaskResponse[], void>({
      query: () => '/mentor/micro-tasks/response',
    }),
    saveMicroTaskResponse: builder.mutation<MicroTaskResponse, { microTaskId: string; reflection: string; allowAnalysis: boolean; completed?: boolean }>({
      query: body => ({ url: '/mentor/micro-tasks/response', method: 'POST', body }),
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled
          dispatch(microTaskApi.util.updateQueryData('getMicroTaskResponses', undefined, draft => {
            const index = draft.findIndex(item => item.microTaskId === data.microTaskId)
            if (index < 0) draft.push(data)
            else draft[index] = data
          }))
        } catch { /* The editor retains the unsaved value. */ }
      },
    }),
    createManualMicroTask: builder.mutation<
      MicroTask,
      {
        title: string
        description?: string
        why?: string
        steps?: string[]
        dueDate?: string
        replaceExisting?: boolean
        date?: string
      }
    >({
      query: body => ({
        url: '/mentor/micro-tasks/manual',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['MicroTasks', 'Journal'],
    }),
    replaceManualMicroTasks: builder.mutation<
      MicroTask[],
      { date: string; tasks: string[] }
    >({
      query: body => ({
        url: '/mentor/micro-tasks/replace',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['MicroTasks', 'Journal', 'Progress'],
    }),
    completeMicroTask: builder.mutation<void, string>({
      query: id => ({ url: `/mentor/micro-tasks/${id}/complete`, method: 'PATCH' }),
      invalidatesTags: ['MicroTasks', 'Journal', 'GamificationProfile', 'Streak', 'Progress'],
    }),
    skipMicroTask: builder.mutation<void, string>({
      query: id => ({ url: `/mentor/micro-tasks/${id}/skip`, method: 'PATCH' }),
      invalidatesTags: ['MicroTasks', 'Journal', 'Progress'],
    }),
    deleteMicroTask: builder.mutation<void, string>({
      query: id => ({ url: `/mentor/micro-tasks/${id}`, method: 'DELETE' }),
      invalidatesTags: ['MicroTasks', 'Journal', 'Progress'],
    }),
    updateMicroTaskDetails: builder.mutation<void, { id: string; title: string; description?: string; dueAt?: string }>({
      query: ({ id, ...body }) => ({ url: `/mentor/micro-tasks/${encodeURIComponent(id)}`, method: 'PATCH', body }),
      invalidatesTags: ['MicroTasks', 'Journal'],
    }),
    updateMicroTaskProgress: builder.mutation<void, { id: string; progressPercent: number }>({
      query: ({ id, progressPercent }) => ({
        url: `/mentor/micro-tasks/${id}/progress`,
        method: 'PATCH',
        body: { progressPercent },
      }),
      invalidatesTags: ['MicroTasks', 'Journal', 'Progress'],
    }),
    updateMicroTaskStep: builder.mutation<void, { id: string; stepIndex: number; done: boolean }>({
      query: ({ id, stepIndex, done }) => ({
        url: `/mentor/micro-tasks/${id}/step`,
        method: 'PATCH',
        body: { stepIndex, done },
      }),
      invalidatesTags: ['MicroTasks', 'Journal', 'GamificationProfile', 'Streak', 'Progress'],
    }),
  }),
  overrideExisting: true,
})

export const {
  useGetMicroTasksQuery,
  useGetMicroTaskResponsesQuery,
  useSaveMicroTaskResponseMutation,
  useCreateManualMicroTaskMutation,
  useReplaceManualMicroTasksMutation,
  useCompleteMicroTaskMutation,
  useDeleteMicroTaskMutation,
  useSkipMicroTaskMutation,
  useUpdateMicroTaskDetailsMutation,
  useUpdateMicroTaskProgressMutation,
  useUpdateMicroTaskStepMutation,
} = microTaskApi
