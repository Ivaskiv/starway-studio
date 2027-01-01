import {
  CreateWheelAssessmentInput,
  WheelAnalysis,
  WheelAssessment,
  type WheelSphereId,
  WHEEL_CATEGORIES,
  isWheelSphereId,
  normalizeWheelAnalysis,
  normalizeWheelAssessment,
  readWheelAnalysis,
  readWheelComparison,
  readWheelHistory,
  toWheelSphereId,
} from '@/features/wheel/types/wheel.types';
import { api } from '@/services/api';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';

type WheelCooldown = {
  canFill: boolean;
  regenCount: number;
  regenLeft: number;
  nextWheelAt: string | null;
  lastWheelAt: string | null;
};

type WheelHistoryResponse = {
  success: boolean;
  count: number;
  wheels: unknown[];
};

type WheelScoreMap = Partial<Record<WheelSphereId, { score: number; note?: string; comment?: string }>>;

type ResultWithStatus = {
  status?: number | string
}

function getCategoryId(value: unknown) {
  return isWheelSphereId(value) ? value : null
}

function getResultStatus(value: unknown) {
  return value && typeof value === 'object'
    ? Reflect.get(value, 'status')
    : undefined
}

const buildScoreMap = (value: unknown): WheelScoreMap => {
  const map: WheelScoreMap = {};
  if (Array.isArray(value)) {
    for (const item of value) {
      const categoryId = getCategoryId(
        typeof item === 'object' && item !== null ? Reflect.get(item, 'categoryId') : undefined
      );
      if (!categoryId) continue;
      const parsedScore = Number(
        typeof item === 'object' && item !== null ? Reflect.get(item, 'score') : 0
      );
      if (!Number.isFinite(parsedScore)) continue;
      const note = typeof item === 'object' && item !== null ? Reflect.get(item, 'note') : undefined
      const comment = typeof item === 'object' && item !== null ? Reflect.get(item, 'comment') : undefined
      map[categoryId] = {
        score: parsedScore,
        note: typeof note === 'string' ? note : typeof comment === 'string' ? comment : undefined,
        comment: typeof comment === 'string' ? comment : undefined,
      };
    }
  } else if (value && typeof value === 'object') {
    for (const [key, rawScore] of Object.entries(value)) {
      if (!isWheelSphereId(key)) continue
      const score = Number(rawScore ?? 0);
      if (!Number.isFinite(score)) continue;
      map[key] = { score };
    }
  }
  return map;
};

const findWeakest = (scores: WheelAssessment['scores']) =>
  scores.reduce((min, current) => (current.score < min.score ? current : min), scores[0]);

const findFocus = (scores: WheelAssessment['scores'], weakest: WheelAssessment['scores'][number]) => {
  const candidates = scores.filter((score) => score.categoryId !== weakest.categoryId && score.score >= 7);
  return candidates.sort((a, b) => b.score - a.score)[0] ?? weakest;
};

// Latest history must contain actual persisted scores; zero is a valid score.
function hasCompletePersistedScores(wheel: unknown): boolean {
  if (!wheel || typeof wheel !== 'object') return false
  const scores = Reflect.get(wheel, 'scores')
  if (!scores || typeof scores !== 'object') return false
  const validScore = (value: unknown) => {
    const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
    return Number.isFinite(number) && number >= 0 && number <= 10
  }
  return WHEEL_CATEGORIES.every(({ id }) => {
    if (Array.isArray(scores)) {
      const entries = scores.filter(item => item && typeof item === 'object' && Reflect.get(item, 'categoryId') === id)
      return entries.length === 1 && validScore(Reflect.get(entries[0], 'score'))
    }
    return Object.prototype.hasOwnProperty.call(scores, id) && validScore(Reflect.get(scores, id))
  })
}

const normalizeWheel = (raw: unknown): WheelAssessment => {
  const scoreMap = buildScoreMap(
    typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'scores') : undefined
  );
  const scores = WHEEL_CATEGORIES.map(category => ({
    categoryId: category.id,
    score: Math.max(0, Math.min(10, Number(scoreMap[category.id]?.score ?? 0))),
    note: scoreMap[category.id]?.note ?? scoreMap[category.id]?.comment,
    comment: scoreMap[category.id]?.comment,
  }));
  const totalScore = scores.reduce((sum, item) => sum + item.score, 0);
  const averageScore = scores.length ? totalScore / scores.length : 0;
  const weakest = scores.length ? findWeakest(scores) : null;
  const focus = weakest && scores.length ? findFocus(scores, weakest) : null;

  return normalizeWheelAssessment({
    id: typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'id') : '',
    userId: typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'userId') : '',
    scores,
    totalScore,
    averageScore,
    strengths: focus ? [focus.categoryId] : [],
    gaps: weakest ? [weakest.categoryId] : [],
    createdAt:
      typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'createdAt') : new Date().toISOString(),
    completedAt:
      typeof raw === 'object' && raw !== null ? Reflect.get(raw, 'updatedAt') : undefined,
    notes:
      typeof raw === 'object' && raw !== null
        ? Reflect.get(raw, 'note') ?? Reflect.get(raw, 'analysis')
        : undefined,
  });
};

function readWheelView(data: unknown): { data: WheelAssessment | null } | { error: FetchBaseQueryError } {
  const payload = data && typeof data === 'object' ? data : null;
  const wheel: unknown = payload ? Reflect.get(payload, 'wheel') : undefined;
  if (wheel === null) return { data: null };
  if (!payload || !hasCompletePersistedScores(wheel)) {
    return { error: { status: 'CUSTOM_ERROR', error: 'INVALID_WHEEL_ASSESSMENT' } };
  }
  return {
    data: {
      ...normalizeWheel(wheel),
      analysis: readWheelAnalysis(Reflect.get(payload, 'analysis')),
      comparison: readWheelComparison(Reflect.get(payload, 'comparison')),
      focusSphere: toWheelSphereId(Reflect.get(payload, 'focusSphere')),
      history: readWheelHistory(Reflect.get(payload, 'history')),
    },
  };
}

export const wheelApi = api.injectEndpoints({
  endpoints: builder => ({
    sendWheelPdfToTelegram: builder.mutation<{ success: boolean; botUsername?: string }, string>({
      query: wheelId => ({
        url: `/wheel/${encodeURIComponent(wheelId)}/pdf/telegram`,
        method: 'POST',
        headers: { 'x-telegram-init-data': (window as typeof window & { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData ?? '' },
      }),
    }),
    downloadWheelPdf: builder.mutation<void | { url: string }, { wheelId: string; createdAt: string; preview?: boolean }>({
      queryFn: async ({ wheelId, createdAt, preview }, _api, _extraOptions, fetchWithBQ) => {
        const date = new Date(createdAt)
        if (!wheelId || Number.isNaN(date.getTime())) return { error: { status: 'CUSTOM_ERROR', error: 'INVALID_WHEEL_PDF' } }
        const result = await fetchWithBQ({
          url: `/wheel/${encodeURIComponent(wheelId)}/pdf`,
          responseHandler: async response => {
            if (!response.ok) return response.text()
            if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/pdf') return null
            return response.blob()
          },
        })
        if (result.error) return { error: result.error }
        if (!(result.data instanceof Blob)) return { error: { status: 'CUSTOM_ERROR', error: 'INVALID_WHEEL_PDF' } }
        try {
          const url = URL.createObjectURL(result.data)
          if (preview) return { data: { url } }
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.download = `wheel-report-${date.toISOString().slice(0, 10)}.pdf`
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setTimeout(() => URL.revokeObjectURL(url), 5000)
          return { data: undefined }
        } catch {
          return { error: { status: 'CUSTOM_ERROR', error: 'WHEEL_PDF_DOWNLOAD_FAILED' } }
        }
      },
    }),
    getWheelEligibility: builder.query<{ eligibility: 'first_free_available' | 'paid_access' | 'subscription_required' }, void>({
      query: () => ({ url: '/wheel/cooldown', params: { eligibility: '1' } }),
      keepUnusedDataFor: 0,
      providesTags: ['WheelCooldown'],
    }),
    /* =========================
       Latest assessment
    ========================== */
    getLatestWheelAssessment: builder.query<WheelAssessment | null, string>({
      queryFn: async (_userId, _api, _extraOptions, fetchWithBQ) => {
        const result = await fetchWithBQ({ url: '/wheel/latest' });
        if ('error' in result) {
          const status = getResultStatus(result.error);
          if (import.meta.env.DEV && status === 403) {
            console.info('[wheel/latest] blocked', {
              status,
              error: result.error,
            })
          }
        const error: FetchBaseQueryError =
          result.error ?? ({ status: 'FETCH_ERROR', error: 'Fetch failed' });
        return { error };
        }

        return readWheelView(result.data);
      },
      keepUnusedDataFor: 300,
      providesTags: ['Wheel'],
    }),

    /** A completed wheel chosen by date; null when it is no longer available. */
    getWheelAssessmentById: builder.query<WheelAssessment | null, string>({
      queryFn: async (wheelId, _api, _extraOptions, fetchWithBQ) => {
        const result = await fetchWithBQ({ url: `/wheel/${encodeURIComponent(wheelId)}` });
        return result.error ? { error: result.error } : readWheelView(result.data);
      },
      providesTags: ['Wheel'],
    }),

    saveWheelFocus: builder.mutation<{ success: boolean }, { userId: string; wheelId: string; sphere: WheelSphereId }>({
      query: ({ wheelId, sphere }) => ({ url: `/wheel/${encodeURIComponent(wheelId)}/focus`, method: 'PUT', body: { sphere } }),
      // The goal map opens right after the choice and must already see it.
      onQueryStarted: async ({ userId, wheelId, sphere }, { dispatch, queryFulfilled }) => {
        try {
          await queryFulfilled;
          dispatch(wheelApi.util.updateQueryData('getLatestWheelAssessment', userId, draft => {
            if (draft?.id === wheelId) draft.focusSphere = sphere;
          }));
          dispatch(wheelApi.util.updateQueryData('getWheelAssessmentById', wheelId, draft => {
            if (draft) draft.focusSphere = sphere;
          }));
        } catch {
          // The screen shows the failure; the saved choice stays as it was.
        }
      },
    }),

    /* =========================
       Create assessment
    ========================== */
    createWheelAssessment: builder.mutation<WheelAssessment, CreateWheelAssessmentInput>({
      query: body => ({
        url: '/wheel',
        method: 'POST',
        body,
      }),
      // fix code_x: backend create endpoint returns { success, wheel }.
      transformResponse: (response: { wheel: unknown }) => {
        const wheel = response?.wheel
        if (!wheel || typeof wheel !== 'object' || typeof Reflect.get(wheel, 'id') !== 'string' || !Reflect.get(wheel, 'id') || !hasCompletePersistedScores(wheel)) {
          throw new Error('INVALID_WHEEL_RESPONSE')
        }
        return normalizeWheel(wheel)
      },
      invalidatesTags: ['Wheel', 'WheelCooldown'],
    }),

    /* =========================
       Cooldown (anti-abuse)
    ========================== */
    getWheelCooldown: builder.query<WheelCooldown, string | void>({
      query: () => ({
        url: '/wheel/cooldown',
      }),
      keepUnusedDataFor: 300,
      providesTags: ['WheelCooldown'],
    }),

    getWheelHistory: builder.query<WheelAssessment[], { userId: string; limit?: number }>({
      query: ({ limit = 12 }) => ({
        url: '/wheel/history',
        params: { limit },
      }),
      transformResponse: (response: WheelHistoryResponse) =>
        Array.isArray(response?.wheels) ? response.wheels.map(normalizeWheel) : [],
      providesTags: ['Wheel'],
    }),

    /* =========================
       Analysis (AI)
    ========================== */
    getWheelAnalysis: builder.query<WheelAnalysis, string>({
      query: () => ({
        url: '/wheel/analytics',
      }),
      transformResponse: (response: { analytics: unknown }) =>
        normalizeWheelAnalysis(response.analytics),
      providesTags: ['WheelAnalysis'],
    }),

    sendWheelTelegramReminder: builder.mutation<{ success: boolean; message?: string }, string>({
      query: wheelId => ({
        url: `/wheel/${wheelId}/telegram-reminder`,
        method: 'POST',
      }),
    }),

    connectTelegramProfile: builder.mutation<
      { success: boolean; message?: string },
      { username?: string; chatId?: string }
    >({
      query: ({ username, chatId }) => ({
        url: '/social/connect',
        method: 'POST',
        body: {
          provider: 'telegram',
          username: username?.trim() || undefined,
          externalId: chatId?.trim() || '',
        },
      }),
    }),
  }),
});

export const {
  useSendWheelPdfToTelegramMutation,
  useDownloadWheelPdfMutation,
  useGetWheelEligibilityQuery,
  useGetLatestWheelAssessmentQuery,
  useGetWheelAssessmentByIdQuery,
  useSaveWheelFocusMutation,
  useCreateWheelAssessmentMutation,
  useGetWheelHistoryQuery,
  useGetWheelCooldownQuery,
  useGetWheelAnalysisQuery,
  useSendWheelTelegramReminderMutation,
  useConnectTelegramProfileMutation,
} = wheelApi;
