import { BaseModal } from '@/features/modals/BaseModal'
import { useRetest } from '@/features/ab-test/hooks/useRetest'
import { RetestQuestionScreen } from '@/features/ab-test/pages/TestPage'
import { Button } from '@/ui'
import { X } from 'lucide-react'
import { useSelector } from 'react-redux'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import type { RootState } from '@/app/store'
import MiniAppLayout from '@/components/miniapp/MiniAppLayout'
import { GlassCard } from '@/ui'
import { Focus, ClipboardList, BarChart3, ChevronDown, CheckCircle2 } from 'lucide-react'
import {
  useGetEntryHistoryQuery,
  useGetRetestHistoryQuery,
  useGetRetestAttemptQuery,
} from '@/features/progress/services/progress.api'
import { DOMINANT_BLOCK_LABELS, TOTAL_BALLS } from '@/features/ab-test/model/config'
import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import { MINI_APP_SESSION_RETRY_TEXT, MINI_APP_TELEGRAM_REQUIRED_TEXT } from '@/features/social/content/miniAppFallback.content'
import MiniAppJournalSection from '@/features/social/components/MiniAppJournalSection'
import MiniAppLibrarySection from '@/features/social/components/MiniAppLibrarySection'
import MiniAppMentorSection from '@/features/social/components/MiniAppMentorSection'
import MiniAppProfileSection from '@/features/social/components/MiniAppProfileSection'
import MiniAppTrackerSection, { journeyStages } from '@/features/social/components/MiniAppTrackerSection'
import { useSystemState } from '@/features/auth/hooks/useSystemState'
import { useGetSummaryQuery } from '@/features/gamification/services/gamification.api'
import { useGenerateDeepLinkMutation } from '@/features/auth/services/deeplinks.api'
import { useMiniAppMentorChat } from '@/features/social/hooks/useMiniAppMentorChat'
import { useMiniAppTelegram } from '@/features/social/hooks/useMiniAppTelegram'
import { useMiniAppViewModel } from '@/features/social/hooks/useMiniAppViewModel'
import { useGetTrialStatusQuery } from '@/features/trial/services/trial.api'
import { useTrackFrontendEventMutation } from '@/features/analytics/services/events.api'
import type { MiniAppLibraryItem, MiniAppPageId } from '@/features/social/types/miniapp'
import { useGetLatestWheelAssessmentQuery } from '@/features/wheel/services/wheel.api'
import { DailyCycleFlow } from '@/features/daily-cycle/pages/DailyCyclePage'
import { ROUTES } from '@/config/routes'

const LIBRARY_ITEMS: MiniAppLibraryItem[] = [
  { title: '5 точок опори', sub: 'Безкоштовно', locked: false },
  { title: 'Система 21', sub: 'Тріал · 33€', locked: false },
  { title: 'Страхи', sub: '33€ · 30 днів', locked: true },
  { title: 'Код змін', sub: '33€ · 30 днів', locked: true },
  { title: 'Стан — ключ до успіху', sub: '10€ · 14 днів', locked: true },
]

export default function MiniAppPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const isDailyCycle = location.pathname === '/miniapp/daily-cycle'

  const page = useMemo<MiniAppPageId>(() => {
    if (location.pathname === '/miniapp/focus') return 'focus'
    if (location.pathname.startsWith('/miniapp/library')) return 'library'
    if (
      location.pathname.startsWith('/miniapp/mentor') ||
      location.pathname.startsWith('/miniapp/ai') ||
      location.pathname.startsWith('/miniapp/assistant')
    ) {
      return 'mentor'
    }
    if (location.pathname.startsWith('/miniapp/tracker')) return 'tracker'
    if (location.pathname.startsWith('/miniapp/journal')) return 'journal'
    if (location.pathname.startsWith('/miniapp/profile')) return 'profile'
    return 'home'
  }, [location.pathname])
  const mentorContext = useMemo(() => {
    const search = new URLSearchParams(location.search)
    return search.get('context')
  }, [location.search])
  const profilePanel = useMemo(() => {
    const search = new URLSearchParams(location.search)
    const panel = search.get('panel')
    if (panel === 'subscription' || panel === 'settings' || panel === 'profile' || panel === 'level_up' || panel === 'journey' || panel === 'path') {
      return panel
    }
    return null
  }, [location.search])

  const user = useSelector((state: RootState) => state.auth.user)
  const userId = user?.id ?? ''
  const { appState: sessionStatus } = useSessionOrchestrator()
  const shouldSkipProtectedQueries = sessionStatus !== 'authenticated'
  const userName = user?.firstName ?? user?.name ?? 'Учень'
  const { subscription, getModuleAccess, state: systemState, isLoading: isSystemLoading, isError: isSystemError } = useSystemState()
  const mentorAccess = getModuleAccess('AI_MENTOR')
  const hasMentorAccessState = systemState?.aiModules?.some((item) => item.moduleId === 'AI_MENTOR' && typeof item.isLocked === 'boolean') ?? false
  const { data: trial } = useGetTrialStatusQuery(undefined, { skip: shouldSkipProtectedQueries || !userId })
  const { data: summary } = useGetSummaryQuery(undefined, { skip: shouldSkipProtectedQueries || !userId })
  const { data: latestWheel } = useGetLatestWheelAssessmentQuery(userId, {
    skip: shouldSkipProtectedQueries || !userId,
  })
  // const { data: weekOverview, isLoading: isWeekOverviewLoading, isError: isWeekOverviewError } = useGetWeekOverviewQuery(undefined, {
  //   skip: shouldSkipProtectedQueries || !userId,
  //   refetchOnMountOrArgChange: true,
  // })
  const [generateDeepLink, { isLoading: isGeneratingCrossChannelLink }] = useGenerateDeepLinkMutation()
  const [trackFrontendEvent] = useTrackFrontendEventMutation()
  const leadEntryTrackedRef = useRef(false)
  const { chatInput, chatMessages, isSending, sendMessage, setChatInput } = useMiniAppMentorChat({
    userId,
    context: page === 'mentor' ? mentorContext : null,
  })
  const { isBootstrappingAuth, telegramUser } = useMiniAppTelegram({
    page,
    onOpenMentor: () => navigate('/miniapp/mentor'),
    onOpenStarway: () => navigate('/miniapp/zoom-calendar'),
  })
  const view = useMiniAppViewModel({
    latestWheel,
    profile: summary,
    telegramUser,
    trial,
    subscription,
    userName,
  })
  const telegramInitData = useMemo(() => {
    if (typeof window === 'undefined') return ''
    const telegram = window as Window & {
      Telegram?: {
        WebApp?: {
          initData?: string
        }
      }
    }

    return telegram.Telegram?.WebApp?.initData?.trim() ?? ''
  }, [])
  const hasTelegramInitData = Boolean(telegramInitData)
  const entryHistory = useGetEntryHistoryQuery(undefined, {
    skip: page !== 'focus' || shouldSkipProtectedQueries || !userId,
    refetchOnMountOrArgChange: true,
  })

  const retest = useRetest(
    userId,
    page === 'focus' && !shouldSkipProtectedQueries,
  )
  const [retestOpen, setRetestOpen] = useState(false)

  const [retestNoticeOpen, setRetestNoticeOpen] = useState(false)

  useEffect(() => {
    setRetestNoticeOpen(false)
  }, [page, userId, sessionStatus])

  async function confirmRetestStart() {
    if (retest.busy || retest.loading) return

    setRetestNoticeOpen(false)

    if (await retest.start()) {
      setRetestOpen(true)
    }
  }


  async function handleCancelRetest() {
    if (retest.busy || retest.loading) return

    if (!window.confirm(
      'Скасувати поточний тест? Попередні результати залишаться збереженими.'
    )) return

    if (await retest.cancel()) {
      setRetestOpen(false)
    }
  }

  const [historyPage, setHistoryPage] = useState(1)
  const [historyAttemptId, setHistoryAttemptId] = useState<string | null>(null)

  const skipRetestHistory =
    page !== 'focus' || shouldSkipProtectedQueries || !userId

  const retestHistory = useGetRetestHistoryQuery(
    { userId, page: 1 },
    {
      skip: skipRetestHistory,
      refetchOnMountOrArgChange: true,
    },
  )

  const latestAttemptId =
    retestHistory.currentData?.attempts[0]?.id ?? ''

  const latestAttempt = useGetRetestAttemptQuery(
    { userId, attemptId: latestAttemptId },
    { skip: skipRetestHistory || !latestAttemptId },
  )

  const olderAttempts = useGetRetestHistoryQuery(
    { userId, page: historyPage },
    {
      skip: skipRetestHistory || historyPage === 1,
      refetchOnMountOrArgChange: true,
    },
  )

  const selectedHistory = useGetRetestAttemptQuery(
    { userId, attemptId: historyAttemptId ?? '' },
    { skip: skipRetestHistory || !historyAttemptId },
  )

  const visibleHistory = historyPage === 1
    ? retestHistory.currentData
    : olderAttempts.currentData

  const completedRetest = retest.attempt?.status === 'COMPLETED'
    ? retest.attempt
    : null

  const latestResult = completedRetest ??
    latestAttempt.currentData

  useEffect(() => {
    setHistoryPage(1)
    setHistoryAttemptId(null)
  }, [userId, page])

  useEffect(() => {
    if (completedRetest && !skipRetestHistory) {
      void retestHistory.refetch()
    }
  }, [completedRetest, skipRetestHistory])


  useEffect(() => {
    setRetestOpen(false)
  }, [page, userId, sessionStatus])

  const handleOpenTelegramSession = async () => {
    const session = mentorContext === 'evening' ? 'evening' : mentorContext === 'morning' ? 'morning' : null
    if (!session) return

    const result = await generateDeepLink({
      action: 'resume_task',
      source: 'miniapp',
      target: 'telegram',
      path: `/dashboard/cycle?session=${session}`,
      payload: {
        session,
        date: new Date().toISOString(),
      },
    }).unwrap()

    window.open(result.telegramUrl, '_blank', 'noopener,noreferrer')
  }

  const handleOpenWebsiteSession = async () => {
    const session = mentorContext === 'evening' ? 'evening' : mentorContext === 'morning' ? 'morning' : null
    if (!session) return

    const result = await generateDeepLink({
      action: 'continue_flow',
      source: 'miniapp',
      target: 'web',
      path: `/dashboard/cycle?session=${session}`,
      payload: {
        session,
        date: new Date().toISOString(),
      },
    }).unwrap()

    window.open(result.webUrl, '_blank', 'noopener,noreferrer')
  }

  useEffect(() => {
    if (!userId || isBootstrappingAuth || leadEntryTrackedRef.current) {
      return
    }

    const search = new URLSearchParams(location.search)
    const utmSource = search.get('utm_source')?.trim() || search.get('utmSource')?.trim() || null
    const utmCampaign = search.get('utm_campaign')?.trim() || search.get('utmCampaign')?.trim() || null
    const productId = search.get('product_id')?.trim() || search.get('productId')?.trim() || null

    leadEntryTrackedRef.current = true
    void trackFrontendEvent({
      userId,
      type: 'lead_entered_app',
      source: 'miniapp',
      state: user?.subscriptionStatus ?? null,
      email: user?.email ?? null,
      utm_source: utmSource,
      utm_campaign: utmCampaign,
      product_id: productId,
      payload: {
        entry: 'miniapp',
        page,
        utmSource,
        utmCampaign,
        productId,
      },
    })
  }, [isBootstrappingAuth, location.search, page, trackFrontendEvent, user?.email, user?.subscriptionStatus, userId])

  if (!isBootstrappingAuth && !hasTelegramInitData) {
    return (
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md items-center justify-center px-4 py-8 text-center">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-6 text-sm text-white/75 shadow-[0_20px_80px_rgba(0,0,0,0.16)]">
          {MINI_APP_TELEGRAM_REQUIRED_TEXT}
        </div>
      </div>
    )
  }

  if (!isBootstrappingAuth && hasTelegramInitData && !userId) {
    return (
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md items-center justify-center px-4 py-8 text-center">
        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/10 px-5 py-6 text-sm text-amber-100 shadow-[0_20px_80px_rgba(0,0,0,0.16)]">
          {MINI_APP_SESSION_RETRY_TEXT}
        </div>
      </div>
    )
  }

  if (isDailyCycle) {
    const closeCycle = () => navigate('/miniapp/tracker?panel=web-map', { state: { webMapReturn: location.state?.webMapReturn } })
    const openTasks = (dateKey?: string) => {
      const params = new URLSearchParams()
      if (dateKey) params.set('date', dateKey)
      navigate(`${ROUTES.TASKS}${params.size ? `?${params.toString()}` : ''}`)
    }
    return (
      <MiniAppLayout activeTab="tracker">
        <button type="button" onClick={closeCycle} className="mx-4 mt-3 min-h-11 text-sm font-semibold text-[var(--text-secondary)]">← НАЗАД</button>
        {!isBootstrappingAuth && sessionStatus === 'authenticated' ? (
          <div className="[&_[aria-label='Закрити_сесію']]:hidden"><DailyCycleFlow embedded onClose={closeCycle} onComplete={closeCycle} onOpenMicroTasks={openTasks} onOpenProgress={() => navigate('/miniapp/tracker')} /></div>
        ) : <p role="status">Синхронізуємо вхід…</p>}
      </MiniAppLayout>
    )
  }

  const focusAnswerDates = (entryHistory.currentData?.history.answers ?? [])
    .flatMap(answer => {
      if (!answer.answeredAt) return []
      const date = new Date(answer.answeredAt)
      return Number.isNaN(date.getTime()) ? [] : [date.getTime()]
    })
    .sort((a, b) => a - b)

  const formatFocusDate = (timestamp: number) =>
    new Intl.DateTimeFormat('uk-UA', {
      timeZone: 'Europe/Kyiv',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(timestamp)

  const focusFirstDate = focusAnswerDates.length
    ? formatFocusDate(focusAnswerDates[0])
    : ''

  const focusLastDate = focusAnswerDates.length
    ? formatFocusDate(focusAnswerDates[focusAnswerDates.length - 1])
    : ''

  const focusDateLabel = focusFirstDate === focusLastDate
    ? focusFirstDate
    : `${focusFirstDate} – ${focusLastDate}`

  if (page === 'home') {
    return <Navigate to={`/miniapp/zoom-calendar${location.search}`} replace />
  }

  return (
    <MiniAppLayout activeTab={page}>
        {isBootstrappingAuth && !userId ? (
          <div className="px-4 pt-6">
            <div className="card-surface liquid-glass p-5 text-center">
              <p className="text-sm font-semibold text-white">Синхронізуємо вхід…</p>
              <p className="mt-2 text-xs text-white/65">
                Підтягуємо сесію з Telegram і відновлюємо доступ без повторного логіну.
              </p>
            </div>
          </div>
        ) : null}

        {!isBootstrappingAuth && page === 'mentor' && !hasMentorAccessState && (
          <p role={isSystemError || (systemState && !isSystemLoading) ? 'alert' : 'status'} className="px-4 pt-6 text-sm text-white/75">
            {isSystemError || (systemState && !isSystemLoading) ? 'Не вдалося перевірити доступ. Спробуй оновити сторінку.' : 'Перевіряємо доступ…'}
          </p>
        )}

        {!isBootstrappingAuth && page === 'mentor' && hasMentorAccessState && mentorAccess.isLocked && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
            <p className="text-sm font-semibold text-white">
              {mentorAccess.lockReason === 'TRIAL_EXPIRED'
                ? 'Пробний період AI-асистента закінчився.'
                : 'AI-асистент доступний з підпискою на ABSystem.'}
            </p>
            <p className="text-xs text-white/65">
              Оформи підписку, щоб отримати доступ до персонального асистента.
            </p>
          </div>
        )}

        {!isBootstrappingAuth && page === 'mentor' && hasMentorAccessState && !mentorAccess.isLocked && (
          <MiniAppMentorSection
            context={mentorContext}
            chatInput={chatInput}
            chatMessages={chatMessages}
            isSending={isSending}
            isSyncing={isGeneratingCrossChannelLink}
            onChatInputChange={setChatInput}
            onSendMessage={sendMessage}
            onOpenTelegram={handleOpenTelegramSession}
            onOpenWebsite={handleOpenWebsiteSession}
          />
        )}

        {!isBootstrappingAuth && page === 'focus' && sessionStatus === 'authenticated' && (
          <section data-focus-section className="min-w-0 space-y-3 px-4 pt-4">
            <header className="flex min-h-11 items-center gap-3">
              <Focus className="h-6 w-6 shrink-0 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">ФОКУС</h1>
            </header>
            {retestOpen && retest.attempt ? (
              <div className="min-w-0 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">ПОВТОРНИЙ ТЕСТ</h2>
                  <button
                    type="button"
                    aria-label="Закрити тест"
                    disabled={retest.busy}
                    className="flex h-11 w-11 items-center justify-center"
                    onClick={() => setRetestOpen(false)}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                {retest.attempt.status === 'COMPLETED' ? (
                  <GlassCard className="space-y-3 p-4">
                    <p className="font-semibold text-[var(--semantic-success)]">
                      Результат збережено
                    </p>
                    <h3 className="font-semibold">
                      {retest.attempt.result?.title}
                    </h3>
                    <p className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                      {retest.attempt.result?.description}
                    </p>
                    <Button
                      variant="glass"
                      fullWidth
                      onClick={() => setRetestOpen(false)}
                    >
                      ДО ФОКУСУ
                    </Button>
                  </GlassCard>
                ) : (
                  <RetestQuestionScreen
                    embedded
                    questions={retest.attempt.questions}
                    currentIndex={retest.currentIndex}
                    totalQuestions={retest.attempt.questions.length}
                    currentBallIndex={retest.currentIndex}
                    isResultView={false}
                    currentQuestion={retest.currentQuestion}
                    selectedAnswerId={retest.selectedAnswerId}
                    submitting={retest.busy || retest.loading}
                    canAdvance={retest.canAdvance}
                    isLastQuestion={retest.isLastQuestion}
                    error={retest.error}
                    handleSelectAnswer={retest.selectAnswer}
                    handleBack={retest.back}
                    handleNext={retest.next}
                  />
                )}
                {retest.attempt?.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="min-h-11 w-full text-center text-xs font-medium text-[var(--text-secondary)]"
                    disabled={retest.busy || retest.loading}
                    onClick={() => void handleCancelRetest()}
                  >
                    СКАСУВАТИ ТЕСТ
                  </button>
                )}

                {retest.error && (
                  <Button
                    variant="glass"
                    fullWidth
                    disabled={retest.busy || retest.loading}
                    onClick={() => void retest.reload()}
                  >
                    ОНОВИТИ ДАНІ
                  </Button>
                )}
              </div>
            ) : <>
            {latestResult ? (
              <GlassCard className="min-w-0 space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">МІЙ РЕЗУЛЬТАТ</h2>
                  <CheckCircle2 className="h-5 w-5 text-[var(--semantic-success)]" />
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>
                    Збережено відповідей: {latestResult.answers.length} із {latestResult.questions.length}
                  </span>
                  <span>
                    {latestResult.completedAt
                      ? new Date(latestResult.completedAt).toLocaleDateString('uk-UA', {
                          timeZone: 'Europe/Kyiv',
                        })
                      : ''}
                  </span>
                </div>

                <progress
                  className="miniapp-progressbar w-full [&::-webkit-progress-value]:bg-[var(--semantic-success)] [&::-moz-progress-bar]:bg-[var(--semantic-success)]"
                  value={latestResult.answers.length}
                  max={latestResult.questions.length}
                  aria-label="Прогрес тесту"
                />

                <details className="group border-t border-[var(--border)] pt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <ClipboardList className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
                    <span className="flex-1">Запитання та відповіді</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>

                  <ol className="divide-y divide-[var(--border)]">
                    {latestResult.questions.map((question, index) => {
                      const answer = latestResult.answers.find(
                        item => item.questionId === question.id,
                      )

                      return (
                        <li key={question.id} className="space-y-2 py-3">
                          <p className="text-sm font-semibold">{index + 1}. {question.prompt}</p>
                          <p className="break-words border-l-2 border-[var(--border-accent)] pl-3 text-sm text-[rgb(var(--accent-soft-rgb))]">
                            {answer?.answer}
                          </p>
                        </li>
                      )
                    })}
                  </ol>
                </details>

                <details className="group border-t border-[var(--border)] pt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <BarChart3 className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
                    <span className="flex-1">Результат тесту</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>

                  <p className="font-semibold">{latestResult.result?.title}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                    {latestResult.result?.description}
                  </p>
                </details>
              </GlassCard>
            ) : retestHistory.isLoading || latestAttempt.isFetching ? (
              <p role="status">Завантажуємо твій результат…</p>
            ) : retestHistory.isError || latestAttempt.isError ? (
              <div role="alert" className="space-y-2">
                <p>Не вдалося завантажити останній результат.</p>
                <Button variant="glass" fullWidth onClick={() => {
                  void retestHistory.refetch()
                  if (latestAttemptId) void latestAttempt.refetch()
                }}>
                  ОНОВИТИ ДАНІ
                </Button>
              </div>
            ) : entryHistory.isLoading ? (
              <p role="status">Завантажуємо твій результат…</p>
            ) : entryHistory.isError ? (
              <div role="alert" className="card-surface space-y-3 p-4">
                <p>Не вдалося завантажити результат.</p>
                <button type="button" className="min-h-11 font-semibold" onClick={() => void entryHistory.refetch()}>
                  ПОВТОРИТИ
                </button>
              </div>
            ) : entryHistory.currentData?.history ? (
              <GlassCard data-focus-result className="min-w-0 space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold uppercase text-[var(--text-primary)]">МІЙ РЕЗУЛЬТАТ</h2>
                  {entryHistory.currentData.history.status === 'completed' && (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--semantic-success)]" aria-label="Тест завершено" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Збережено відповідей: {entryHistory.currentData.history.answers.length} із {TOTAL_BALLS}</span>
                  <span className="shrink-0 text-right text-[var(--text-muted)]">
                    {focusDateLabel}
                  </span>
                </div>
                <progress
                  className={`miniapp-progressbar w-full ${entryHistory.currentData.history.answers.length === TOTAL_BALLS
                    ? '[&::-webkit-progress-value]:bg-[var(--semantic-success)] [&::-moz-progress-bar]:bg-[var(--semantic-success)]'
                    : '[&::-webkit-progress-value]:bg-[rgb(var(--accent-soft-rgb))] [&::-moz-progress-bar]:bg-[rgb(var(--accent-soft-rgb))]'}`}
                  value={entryHistory.currentData.history.answers.length}
                  max={TOTAL_BALLS}
                  aria-label="Прогрес тесту"
                />
                {entryHistory.currentData.history.answers.length > 0 && (
                  <details className="group min-w-0 border-t border-[var(--border)] pt-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                      <ClipboardList className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
                      <span className="min-w-0 flex-1">Мої запитання та відповіді</span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--accent)] transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <p className="mb-3 text-xs text-[var(--text-muted)]">Твої збережені відповіді. Формулювання запитань наведено за поточною версією тесту.</p>
                    <ol className="divide-y divide-[var(--border)]">
                      {entryHistory.currentData.history.answers.map((item, index) => (
                        <li key={item.questionId} className="min-w-0 space-y-3 py-3">
                          <p className="text-sm font-semibold leading-relaxed text-[var(--text-primary)]">{index + 1}. {item.question ?? 'Текст запитання недоступний'}</p>
                          <div className="space-y-1 border-l-2 border-[var(--border-accent)] pl-3">

                            <p className="break-words text-sm leading-relaxed text-[rgb(var(--accent-soft-rgb))] brightness-150">{item.answer ?? 'Текст відповіді недоступний'}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                {entryHistory.currentData.dominantBlock && (
                  <details className="group min-w-0 border-t border-[var(--border)] pt-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                      <BarChart3 className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" />
                      <span className="min-w-0 flex-1">Мій результат тесту</span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--accent)] transition-transform group-open:rotate-180" aria-hidden="true" />
                    </summary>
                    <p className="font-semibold">{DOMINANT_BLOCK_LABELS[entryHistory.currentData.dominantBlock]}</p>
                    {entryHistory.currentData.currentResultDescription && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                        {entryHistory.currentData.currentResultDescription}
                      </p>
                    )}
                    <p className="mt-3 text-xs text-[var(--text-muted)]">
                      Поточне пояснення твого результату. Початковий звіт недоступний.
                    </p>
                  </details>
                )}
                {entryHistory.currentData.history.answers.length === 0 && !entryHistory.currentData.dominantBlock && (
                  <p className="text-sm">Збережених результатів тесту ще немає.</p>
                )}
              </GlassCard>
            ) : (
              <p role="status">Результат тесту недоступний.</p>
            )}
            {retest.error && (
              <p role="alert" className="text-sm">{retest.error}</p>
            )}
            <Button
              variant="glass"
              fullWidth
              disabled={retest.loading || retest.busy}
              onClick={async () => {
                if (retest.attempt?.status === 'DRAFT') {
                    setRetestOpen(true)
                  } else {
                    setRetestNoticeOpen(true)
                  }
              }}
            >
              {retest.loading
                ? 'ЗАВАНТАЖЕННЯ…'
                : retest.attempt?.status === 'DRAFT'
                  ? 'ПРОДОВЖИТИ ТЕСТ'
                  : 'ПРОЙТИ ТЕСТ ЩЕ РАЗ'}
            </Button>
                {retest.attempt?.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="min-h-11 w-full text-center text-xs font-medium text-[var(--text-secondary)]"
                    disabled={retest.busy || retest.loading}
                    onClick={() => void handleCancelRetest()}
                  >
                    СКАСУВАТИ ТЕСТ
                  </button>
                )}

            {retest.error && (
              <Button
                variant="glass"
                fullWidth
                disabled={retest.loading || retest.busy}
                onClick={() => void retest.reload()}
              >
                ОНОВИТИ ДАНІ
              </Button>
            )}
            {retestNoticeOpen && !skipRetestHistory && (
              <BaseModal
                isOpen
                onClose={() => setRetestNoticeOpen(false)}
                fitVisualViewport
                containerClassName="z-[100] p-3"
                panelClassName="max-w-sm min-w-0 max-h-[85vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)] p-4 shadow-xl"
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="retest-notice-title"
                  className="space-y-4"
                >
                  <header className="flex items-center justify-between gap-2">
                    <h2
                      id="retest-notice-title"
                      className="text-sm font-semibold text-[var(--text-primary)]"
                    >
                      ПОВТОРНЕ ТЕСТУВАННЯ
                    </h2>
                    <button
                      type="button"
                      aria-label="Закрити"
                      className="flex h-11 w-11 shrink-0 items-center justify-center"
                      onClick={() => setRetestNoticeOpen(false)}
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </header>

                  <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                    Рекомендуємо проходити тест не частіше одного разу на місяць.
                    Надто часте тестування може спотворити картину твоїх змін.
                  </p>

                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    Дай собі час попрацювати над собою, застосувати отримані
                    рекомендації та відстежити свій прогрес.
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="glass"
                      fullWidth
                      onClick={() => setRetestNoticeOpen(false)}
                    >
                      ПІЗНІШЕ
                    </Button>
                    <Button
                      fullWidth
                      disabled={retest.busy || retest.loading}
                      onClick={() => void confirmRetestStart()}
                    >
                      ПРОЙТИ ТЕСТ
                    </Button>
                  </div>
                </section>
              </BaseModal>
            )}

            <GlassCard className="min-w-0 p-4">
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                  <ClipboardList className="h-5 w-5 shrink-0 text-[rgb(var(--accent-soft-rgb))]" />
                  <span className="flex-1 text-sm font-semibold">ІСТОРІЯ ПРОХОДЖЕНЬ</span>
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>

                {(retestHistory.isLoading || olderAttempts.isFetching) && (
                  <p role="status" className="text-sm">Завантажуємо історію…</p>
                )}

                {(retestHistory.isError || olderAttempts.isError) && (
                  <p role="alert" className="text-sm">Не вдалося завантажити історію.</p>
                )}

                <div className="divide-y divide-[var(--border)]">
                  {visibleHistory?.attempts
                    .filter(item => item.id !== latestResult?.id)
                    .map(item => (
                      <div key={item.id} className="py-2">
                        <button
                          type="button"
                          className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
                          aria-expanded={historyAttemptId === item.id}
                          onClick={() => setHistoryAttemptId(
                            historyAttemptId === item.id ? null : item.id,
                          )}
                        >
                          <span className="text-sm font-medium">
                            {item.result?.title}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {item.completedAt
                              ? new Date(item.completedAt).toLocaleDateString('uk-UA', {
                                  timeZone: 'Europe/Kyiv',
                                })
                              : ''}
                          </span>
                          <ChevronDown className="h-4 w-4 shrink-0" />
                        </button>

                        {historyAttemptId === item.id && (
                          <div className="space-y-3 py-2">
                            {selectedHistory.isFetching && (
                              <p role="status">Завантажуємо відповіді…</p>
                            )}

                            {selectedHistory.isError && (
                              <p role="alert">Не вдалося завантажити тест.</p>
                            )}

                            {selectedHistory.currentData?.id === item.id && (
                              <>
                                <p className="whitespace-pre-wrap text-sm">
                                  {selectedHistory.currentData.result?.description}
                                </p>

                                <ol className="divide-y divide-[var(--border)]">
                                  {selectedHistory.currentData.questions.map((question, index) => (
                                    <li key={question.id} className="space-y-2 py-3">
                                      <p className="text-sm font-medium">
                                        {index + 1}. {question.prompt}
                                      </p>
                                      <p className="text-sm text-[rgb(var(--accent-soft-rgb))]">
                                        {selectedHistory.currentData?.answers.find(
                                          answer => answer.questionId === question.id,
                                        )?.answer}
                                      </p>
                                    </li>
                                  ))}
                                </ol>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ))}

                  {latestResult && visibleHistory && !visibleHistory.hasMore &&
                    entryHistory.currentData?.history && (
                      <details className="py-3">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                          <span className="text-sm font-medium">Початковий тест</span>
                          <span className="text-xs text-[var(--text-secondary)]">
                            {focusDateLabel}
                          </span>
                          <ChevronDown className="h-4 w-4 shrink-0" />
                        </summary>

                        <p className="my-2 font-semibold">
                          {entryHistory.currentData.dominantBlock
                            ? DOMINANT_BLOCK_LABELS[entryHistory.currentData.dominantBlock]
                            : ''}
                        </p>

                        <p className="whitespace-pre-wrap text-sm">
                          {entryHistory.currentData.currentResultDescription}
                        </p>

                        <p className="my-2 text-xs text-[var(--text-muted)]">
                          Початковий звіт недоступний. Показано поточне пояснення результату.
                        </p>

                        <ol className="divide-y divide-[var(--border)]">
                          {entryHistory.currentData.history.answers.map((item, index) => (
                            <li key={item.questionId} className="space-y-2 py-3">
                              <p className="text-sm font-medium">{index + 1}. {item.question}</p>
                              <p className="text-sm text-[rgb(var(--accent-soft-rgb))]">
                                {item.answer}
                              </p>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  {historyPage > 1 && (
                    <button
                      type="button"
                      className="min-h-11 text-xs font-semibold"
                      onClick={() => {
                        setHistoryAttemptId(null)
                        setHistoryPage(value => value - 1)
                      }}
                    >
                      НАЗАД
                    </button>
                  )}

                  {visibleHistory?.hasMore && (
                    <button
                      type="button"
                      className="ml-auto min-h-11 text-xs font-semibold"
                      onClick={() => {
                        setHistoryAttemptId(null)
                        setHistoryPage(value => value + 1)
                      }}
                    >
                      ДАВНІШІ
                    </button>
                  )}
                </div>
              </details>
            </GlassCard>

            <GlassCard
              className="min-w-0 space-y-3 p-4"
              data-focus-absystem-journey
            >
              <h2 className="text-sm font-semibold">
                ТВІЙ ШЛЯХ ЗМІН
              </h2>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Від усвідомлення свого стану до системних змін у житті.
              </p>

              <ol className="space-y-0">
                {journeyStages.map((stage, index) => (
                  <li
                    key={stage.label}
                    className="relative flex min-w-0 gap-3 pb-3 last:pb-0"
                  >
                    {index < journeyStages.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 left-4 top-8 border-l border-[var(--border-accent)]"
                      />
                    )}

                    <span
                      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-accent)] bg-[var(--bg-primary)] text-xs font-semibold text-[rgb(var(--accent-soft-rgb))]"
                    >
                      {index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs font-semibold">
                        {stage.label}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {stage.purpose}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <Button
                fullWidth
                onClick={() => navigate('/miniapp/tracker')}
              >
                ПЕРЕЙТИ ДО ABSYSTEM
              </Button>
            </GlassCard>
            </>}
          </section>
        )}

        {!isBootstrappingAuth && page === 'tracker' && (
          <MiniAppTrackerSection currentDay={view.trialDay} />
        )}

        {!isBootstrappingAuth && page === 'journal' && (
          <div className="px-4 pt-3">
            <button type="button" onClick={() => {
              if (typeof window.history.state?.idx === 'number' && window.history.state.idx > 0) navigate(-1)
              else navigate('/miniapp/zoom-calendar?zoomRole=user')
            }} className="min-h-11 text-sm font-semibold text-[var(--text-secondary)]">← НАЗАД</button>
            <MiniAppJournalSection showHeader />
          </div>
        )}

        {!isBootstrappingAuth && page === 'library' && (
          <MiniAppLibrarySection items={LIBRARY_ITEMS} />
        )}

        {!isBootstrappingAuth && page === 'profile' && (profilePanel === 'subscription' || profilePanel === 'level_up') && (
          <button type="button" onClick={() => navigate('/miniapp/profile')} className="mx-4 mt-3 min-h-11 text-sm font-semibold text-[var(--text-secondary)]">← НАЗАД</button>
        )}
        {!isBootstrappingAuth && page === 'profile' && (
          <MiniAppProfileSection
            displayName={view.displayName}
            panel={profilePanel}
          />
        )}
    </MiniAppLayout>
  )
}
