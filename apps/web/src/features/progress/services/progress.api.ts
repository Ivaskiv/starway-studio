import type { RetestAttempt } from '@/features/ab-test/hooks/useRetest';
// frontend/src/features/progress/services/progress.api.ts
import { api } from '@/services/api';
import type { Progress } from '../types/progress.types';

export interface EntryHistory {
  type?: string;
  dominantBlock?: 'state' | 'goal' | 'choice' | 'decision' | 'action';
  currentResultDescription: string | null;
  nextAction?: string;
  history: {
    status: 'idle' | 'active' | 'completed' | 'abandoned';
    answers: Array<{ questionId: string; answerId: string; question: string | null; answer: string | null; answeredAt: string | null }>;
    answerDefinitions: 'current';
    focusOpenedAt: string | null;
    focusPaymentRecordedAt: string | null;
    report: null;
    narrative: null;
    historicalReportStatus: 'unverified';
  };
}

export interface UserJourney {
  current: {
    lifecycle: string;
    result: { title: string; explanation: string } | null;
  };
  nextAction: { label: string; href: string } | null;
  history: Array<{ type: string; title: string; at: string }>;
  missingInstagramFirstTouch: boolean;
  access: {
    focus: string;
    absystem: string;
    zoom: string;
    materials: string;
  };
}

export interface RetestHistory {
  attempts: Array<Pick<
    RetestAttempt,
    'id' | 'status' | 'startedAt' | 'completedAt' | 'result'
  >>;
  page: number;
  hasMore: boolean;
}

export const progressApi = api.injectEndpoints({
  endpoints: builder => ({
    getRetestHistory: builder.query<
      RetestHistory,
      { userId: string; page: number }
    >({
      query: ({ page }) => `/ab-test/attempts?page=${page}`,
      keepUnusedDataFor: 0,
    }),
    getRetestAttempt: builder.query<
      RetestAttempt,
      { userId: string; attemptId: string }
    >({
      query: ({ attemptId }) =>
        `/ab-test/attempts/${encodeURIComponent(attemptId)}`,
      keepUnusedDataFor: 0,
    }),

    getEntryHistory: builder.query<EntryHistory, void>({
      query: () => '/ab-test/result?includeHistory=1',
    }),
    getUserJourney: builder.query<UserJourney, void>({
      query: () => '/user-journey',
    }),
    // 1️ Прогрес конкретного користувача
    getProgress: builder.query<Progress, string>({
      query: userId => `/progress/${userId}`, // userId передається в URL
      providesTags: ['UserProgress'],
    }),

    // 2️ Огляд прогресу всіх користувачів (для адміна)
    getAdminProgressOverview: builder.query<Progress[], void>({
      query: () => '/progress/admin/overview',
      providesTags: ['AdminProgress'],
    }),

    // 3️ Загальний огляд прогресу
    getProgressOverview: builder.query<Progress[], void>({
      query: () => '/progress/overview',
      providesTags: ['UserProgress'],
    }),

    // 4️ Прогрес за певною датою
    getProgressByDate: builder.query<Progress[], { userId: string; date: string }>({
      query: ({ userId, date }) => `/progress/${userId}/date?date=${date}`,
      providesTags: ['UserProgress'],
    }),

    // 5️ Щотижневі активності
    getWeeklyActivity: builder.query<Progress[], { userId: string }>({
      query: ({ userId }) => `/progress/${userId}/weekly`,
      providesTags: ['UserProgress'],
    }),
  }),
});

export const {
  useGetRetestHistoryQuery,
  useGetRetestAttemptQuery,
  useGetEntryHistoryQuery,
  useGetUserJourneyQuery,
  useGetProgressQuery,
  useGetAdminProgressOverviewQuery,
  useGetProgressOverviewQuery,
  useGetProgressByDateQuery,
  useGetWeeklyActivityQuery,
} = progressApi;
