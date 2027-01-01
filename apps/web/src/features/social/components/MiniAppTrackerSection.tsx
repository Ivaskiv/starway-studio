import MentorProgressContent from '@/features/progress/components/MentorProgressContent'
import { PdfPreviewPanel } from '@/features/daily-cycle/components/PdfPreviewPanel'
import { useGetEntryHistoryQuery } from '@/features/progress/services/progress.api'
import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import { useAuth } from '@/features/auth/hooks/useAuth'
import WheelChart from '@/features/wheel/components/WheelChart'
import { useDownloadWheelPdfMutation, useGetLatestWheelAssessmentQuery, useGetWheelEligibilityQuery, useSendWheelPdfToTelegramMutation } from '@/features/wheel/services/wheel.api'
import { WheelAnalysisCard } from '@/features/wheel/components/WheelAnalysisCard'
import { WheelForm } from '@/features/wheel/components/WheelForm'
import { WHEEL_TEXTS } from '@/features/wheel/constants/texts'
import { WHEEL_CATEGORIES, type WheelSphereId } from '@/features/wheel/types/wheel.types'
import { BaseModal } from '@/features/modals/BaseModal'
import { DailyCycleFlow } from '@/features/daily-cycle/pages/DailyCyclePage'
import { DOMINANT_BLOCK_LABELS } from '@/features/ab-test/model/config'
import { TOTAL_BALLS } from '@/features/ab-test/model/config'
import { ArrowLeft, Check, ChevronDown, Flag, Sun, Target, X } from 'lucide-react'
import VisionPage from '@/features/vision/pages/VisionPage'
import ProtectedRoute from '@/features/auth/components/ProtectedRoute'
import { ROUTES } from '@/config/routes'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

interface MiniAppTrackerSectionProps {
  currentDay: number
}

const sphereTopics: Record<WheelSphereId, string> = {
  finance: 'фінансів', career: 'самореалізації', relationships: 'стосунків',
  energy: 'енергії та відновлення', freedom: 'особистого часу і свободи', mind: 'внутрішнього спокою',
  health: 'здоров’я', selfDevelopment: 'навчання і розвитку',
}

export const journeyStages = [
  { label: 'СТАН', purpose: 'Усвідомити свій поточний стан і точку старту.' },
  { label: 'ЦІЛЬ', purpose: 'Визначити напрям і результат, до якого прагнеш.' },
  { label: 'ВИБІР', purpose: 'Обрати те, що наближає тебе до цілі.' },
  { label: 'РІШЕННЯ', purpose: 'Прийняти рішення рухатися обраним шляхом.' },
  { label: 'ДІЯ', purpose: 'Втілювати рішення у щоденних діях.' },
] as const

export default function MiniAppTrackerSection({
  currentDay,
}: MiniAppTrackerSectionProps) {
  const navigate = useNavigate()
  const [daySession, setDaySession] = useState<'morning' | 'evening' | null>(null)
  const daySessionTrigger = useRef<HTMLElement | null>(null)
  const [dayToolbarTarget, setDayToolbarTarget] = useState<HTMLDivElement | null>(null)

  const closeDaySession = () => {
    setDaySession(null)
    daySessionTrigger.current?.focus()
  }

  const openDailyCycle = (session?: 'morning' | 'evening' | 'tasks') => {
    if (session === 'tasks') {
      navigate(ROUTES.TASKS)
      return
    }

    if (!session) {
      navigate(`${ROUTES.MINIAPP}/daily-cycle`)
      return
    }

    daySessionTrigger.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    setDaySession(session)
  }
  const { search } = useLocation()
  const showingEntry = new URLSearchParams(search).get('panel') === 'entry'
  const showingWheel = new URLSearchParams(search).get('panel') === 'wheel'
  const showingWebMap = new URLSearchParams(search).get('panel') === 'web-map'
  const [entryTab, setEntryTab] = useState<'result' | 'answers' | 'history'>('result')
  const [journeyStage, setJourneyStage] = useState(0)
  const [expandedAnswer, setExpandedAnswer] = useState<string | null>(null)
  const [showAllAnswers, setShowAllAnswers] = useState(false)
  const [interpretationExpanded, setInterpretationExpanded] = useState(false)
  const [wheelFormOpen, setWheelFormOpen] = useState(false)
  const [wheelCheck, setWheelCheck] = useState<'checking' | 'unconfirmed' | 'ready' | null>(null)
  const [selectedSphere, setSelectedSphere] = useState<WheelSphereId | null>(null)
  const sphereTrigger = useRef<HTMLButtonElement | null>(null)
  const sphereClose = useRef<HTMLButtonElement | null>(null)
  const [downloadWheelPdf] = useDownloadWheelPdfMutation()
  const [sendWheelPdfToTelegram] = useSendWheelPdfToTelegramMutation()
  const pdfPending = useRef(false)
  const pdfCache = useRef<{ key: string; blob: Blob } | null>(null)
  const pdfUrl = useRef<string | null>(null)
  const pdfGeneration = useRef(0)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null)
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'loading' | 'success' | 'forbidden' | 'unauthorized' | 'error'>('idle')
  useEffect(() => {
    if (!showingEntry) { setEntryTab('result'); setExpandedAnswer(null); setShowAllAnswers(false); setInterpretationExpanded(false) }
  }, [showingEntry])
  const { appState } = useSessionOrchestrator()
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const closeSphere = () => { setSelectedSphere(null); sphereTrigger.current?.focus() }
  useEffect(() => {
    if (!selectedSphere) return
    sphereClose.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeSphere() }
      if (event.key === 'Tab') { event.preventDefault(); sphereClose.current?.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedSphere])
  useEffect(() => { if (!showingWheel) setSelectedSphere(null) }, [showingWheel, userId])
  useEffect(() => {
    setPdfPreviewUrl(null)
    return () => {
      pdfGeneration.current++
      if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current)
      pdfUrl.current = null
      pdfCache.current = null
    }
  }, [showingWheel, userId])
  const latestWheel = useGetLatestWheelAssessmentQuery(userId, { skip: !showingWheel || appState !== 'authenticated' || !userId })
  const eligibility = useGetWheelEligibilityQuery(undefined, { skip: !showingWheel || appState !== 'authenticated' || !userId, refetchOnMountOrArgChange: true })
  const { data, isLoading, isFetching, isError, error } = useGetEntryHistoryQuery(undefined, {
    skip: !showingEntry || appState !== 'authenticated',
  })

  const reconcileWheel = async () => {
    setWheelCheck('checking')
    try {
      const latest = await latestWheel.refetch()
      if (latest.data) {
        setWheelFormOpen(false)
        setWheelCheck(null)
        return
      }
      if (latest.error || latest.data !== null) { setWheelCheck('unconfirmed'); return }
      const access = await eligibility.refetch()
      if (!access.error && (access.data?.eligibility === 'first_free_available' || access.data?.eligibility === 'paid_access')) setWheelCheck('ready')
      else setWheelCheck('unconfirmed')
    } catch { setWheelCheck('unconfirmed') }
  }

  const handlePreviewPdf = async (wheelId: string, createdAt: string) => {
    if (pdfPending.current) return
    pdfPending.current = true
    setPdfStatus('loading')
    const generation = pdfGeneration.current
    let url: string | undefined
    try {
      const key = `${userId}:${wheelId}`
      if (pdfCache.current?.key === key) url = URL.createObjectURL(pdfCache.current.blob)
      else {
        const result = await downloadWheelPdf({ wheelId, createdAt, preview: true }).unwrap()
        if (!result?.url) throw new Error('PDF unavailable')
        url = result.url
        const blob = await (await fetch(url)).blob()
        if (pdfGeneration.current === generation) pdfCache.current = { key, blob }
      }
      if (pdfGeneration.current !== generation) { URL.revokeObjectURL(url); return }
      pdfUrl.current = url
      setPdfPreviewUrl(url)
      setPdfStatus('idle')
    } catch (error) {
      if (url) URL.revokeObjectURL(url)
      if (pdfGeneration.current !== generation) return
      const status = typeof error === 'object' && error !== null ? Reflect.get(error, 'status') : undefined
      setPdfStatus(status === 403 ? 'forbidden' : status === 401 ? 'unauthorized' : 'error')
    } finally {
      pdfPending.current = false
    }
  }

  if (showingWebMap) return <div className="min-w-0 space-y-4 px-4 pt-2 pb-4"><div className="sticky top-0 z-20 -mx-4 bg-[var(--bg-primary)] px-4 py-2"><button type="button" onClick={() => navigate('/miniapp/tracker')} className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> ABSYSTEM</button></div>{appState === 'authenticated' && userId ? <ProtectedRoute ability="dashboard.view" showDeniedScreen><VisionPage embedded /></ProtectedRoute> : <><h1 className="text-xl font-semibold text-[var(--text-primary)]">WEB-КАРТА</h1><p role="status">Для перегляду потрібен вхід.</p></>}</div>

  if (showingWheel) {
    const wheel = latestWheel.data
    const sphereScore = wheel?.scores.find(score => score.categoryId === selectedSphere)
    const sphereCategory = WHEEL_CATEGORIES.find(category => category.id === selectedSphere)
    if (pdfPreviewUrl && wheel) return <div className="min-w-0 px-4 py-2"><PdfPreviewPanel iconClose pdfBlob={pdfCache.current?.blob} pdfPreviewUrl={pdfPreviewUrl} pdfPreviewTitle="Колесо балансу" pdfDownloadFilename={`wheel-report-${new Date(wheel.createdAt).toISOString().slice(0, 10)}.pdf`} onTelegramDownload={async () => { const result = await sendWheelPdfToTelegram(wheel.id).unwrap(); if (!result.success) throw new Error('delivery failed'); return result.botUsername }} onClose={() => { URL.revokeObjectURL(pdfPreviewUrl); pdfUrl.current = null; setPdfPreviewUrl(null) }} /></div>
    const errorStatus = latestWheel.error && 'status' in latestWheel.error ? latestWheel.error.status : undefined
    const complete = wheel && Array.isArray(wheel.scores) && wheel.scores.length === WHEEL_CATEGORIES.length && WHEEL_CATEGORIES.every(({ id }) => wheel.scores.filter(score => score.categoryId === id && Number.isFinite(score.score) && score.score >= 0 && score.score <= 10).length === 1)
    const date = wheel?.createdAt ? new Date(wheel.createdAt) : null
    const dateLabel = date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('uk-UA') : 'Дата недоступна'
    const legacySummary = wheel?.notes?.match(
      /^Фокус на сфері ([A-Za-z]+)\. Слабка сфера ([A-Za-z]+) потребує системної уваги\.$/
    )
    const currentSummary = wheel?.notes?.match(
      /^Сфера фокусу — (.+)\. Більше уваги варто приділити сфері «(.+)»\.$/
    )
    const focusLabel = legacySummary
      ? WHEEL_CATEGORIES.find(category => category.id === legacySummary[1])?.nameUk
      : currentSummary?.[1]
    const weakLabel = legacySummary
      ? WHEEL_CATEGORIES.find(category => category.id === legacySummary[2])?.nameUk
      : currentSummary?.[2]
    const focusScore = wheel?.scores.find(score => WHEEL_CATEGORIES.some(category => category.id === score.categoryId && category.nameUk === focusLabel))?.score
    const weakScore = wheel?.scores.find(score => WHEEL_CATEGORIES.some(category => category.id === score.categoryId && category.nameUk === weakLabel))?.score
    return <div className="space-y-4 px-4 pt-2 pb-4">
      <div className="sticky top-0 z-20 -mx-4 bg-[var(--bg-primary)] px-4 py-2"><button type="button" onClick={() => navigate('/miniapp/tracker')} className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> ABSYSTEM</button></div>
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">КОЛЕСО БАЛАНСУ</h1>
      {wheelFormOpen ? <><div hidden={wheelCheck === 'checking' || wheelCheck === 'unconfirmed'}><WheelForm responsive userId={userId} retryDisabled={wheelCheck === 'checking' || wheelCheck === 'unconfirmed'} onCancel={() => { setWheelFormOpen(false); setWheelCheck(null) }} onComplete={() => { setWheelFormOpen(false); setWheelCheck(null); void latestWheel.refetch() }} onUnconfirmed={() => { void reconcileWheel() }} /></div>{wheelCheck === 'checking' && <p role="status">Перевіряємо збереження…</p>}{wheelCheck === 'unconfirmed' && <div role="alert"><p>Не вдалося підтвердити збереження</p><button type="button" onClick={() => void reconcileWheel()}>ПЕРЕВІРИТИ ЩЕ РАЗ</button></div>}{wheelCheck === 'ready' && <p role="status">Збереженого колеса не знайдено. Можна повторити спробу.</p>}</> : appState !== 'authenticated' || !userId ? <p role="status">Для перегляду потрібен вхід.</p> : latestWheel.isLoading || latestWheel.isFetching ? <p role="status">Завантажуємо колесо балансу…</p> : (wheel === null || (errorStatus === 403 && eligibility.data?.eligibility === 'first_free_available')) ? <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"><p>Ти ще не заповнювала Колесо балансу.</p>{eligibility.isLoading || eligibility.isFetching ? <p role="status">Перевіряємо доступ…</p> : eligibility.isError || !eligibility.data ? <div role="alert"><p>Не вдалося перевірити доступ.</p><button type="button" onClick={() => void eligibility.refetch()}>СПРОБУВАТИ ЩЕ РАЗ</button></div> : <button type="button" disabled={eligibility.data.eligibility !== 'first_free_available' && eligibility.data.eligibility !== 'paid_access'} onClick={() => { setWheelCheck(null); setWheelFormOpen(true) }} className="mt-3">ПРОЙТИ КОЛЕСО</button>}</section> : latestWheel.isError ? <p role="alert">{errorStatus === 403 ? (eligibility.isLoading || eligibility.isFetching ? 'Перевіряємо доступ…' : eligibility.isError && (!eligibility.error || !('status' in eligibility.error) || eligibility.error.status !== 403) ? <>Не вдалося перевірити доступ. <button type="button" onClick={() => void eligibility.refetch()}>СПРОБУВАТИ ЩЕ РАЗ</button></> : 'Доступ обмежено.') : errorStatus === 'CUSTOM_ERROR' ? 'Некоректні дані збереженого колеса.' : 'Не вдалося завантажити колесо. Спробуйте пізніше.'}</p> : !complete ? <p role="alert">{wheel === undefined ? 'Завантажуємо колесо балансу…' : 'Некоректні дані збереженого колеса.'}</p> : <section className="min-w-0">
        <div className="grid min-w-0 items-center gap-3 min-[560px]:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="order-2 min-w-0">
          <WheelChart scores={wheel.scores} size={320} responsive showDetails showInsights={false} />
        </div>
        <div className="order-1 relative mt-2 flex min-w-0 flex-col justify-center rounded-3xl border border-blue-500/40 border-t-transparent bg-gradient-to-br from-blue-500/15 via-[var(--bg-primary)] to-[var(--bg-primary)] p-4 text-center shadow-[0_0_24px_rgba(59,130,246,0.12)] min-[560px]:aspect-square">
          <div aria-hidden="true" data-date-border className="pointer-events-none absolute top-0 left-6 right-5 flex -translate-y-1/2 items-center"><span className="flex-1 border-t border-blue-500/40" /><span className="invisible px-2 text-base">{dateLabel}</span></div>
          <time className="absolute top-0 right-5 -translate-y-1/2 px-2 text-base text-[var(--text-muted)]" dateTime={date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined}>{dateLabel}</time>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--text-muted)]">СЕРЕДНІЙ БАЛ</p>
          <p className="mt-2 text-5xl font-bold tracking-tight tabular-nums text-[var(--text-primary)] min-[560px]:text-6xl min-[768px]:text-7xl">
            {wheel.averageScore.toLocaleString('uk-UA', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            <span className="ml-1 text-lg font-normal text-[var(--text-muted)]">/ 10</span>
          </p>
        </div>
        </div>
        {focusLabel && weakLabel ? (
          <div className="mt-3 grid min-w-0 gap-3 min-[375px]:grid-cols-2">
            <div className={`relative rounded-2xl border border-green-500/40 ${focusScore != null ? 'border-t-transparent' : ''} bg-green-500/10 p-4 shadow-[0_0_18px_rgba(34,197,94,0.08)]`}>
              {focusScore != null && <><div aria-hidden="true" data-priority-border className="pointer-events-none absolute top-0 left-4 right-4 flex -translate-y-1/2 items-center"><span className="flex-1 border-t border-green-500/40" /><span className="invisible px-1 text-sm font-semibold">{focusScore}/10</span></div><span data-priority-score="focus" className="absolute top-0 right-4 -translate-y-1/2 px-1 text-sm font-semibold text-green-400">{focusScore}/10</span></>}
              <p className="text-xs font-semibold uppercase tracking-wide text-green-400">СФЕРА ФОКУСУ</p>
              <p className="mt-1 text-lg font-semibold text-[var(--text-primary)]">{focusLabel}</p>
            </div>
            <div className={`relative rounded-2xl border border-red-500/40 ${weakScore != null ? 'border-t-transparent' : ''} bg-red-500/10 p-4 shadow-[0_0_18px_rgba(239,68,68,0.08)]`}>
              {weakScore != null && <><div aria-hidden="true" data-priority-border className="pointer-events-none absolute top-0 left-4 right-4 flex -translate-y-1/2 items-center"><span className="flex-1 border-t border-red-500/40" /><span className="invisible px-1 text-sm font-semibold">{weakScore}/10</span></div><span data-priority-score="attention" className="absolute top-0 right-4 -translate-y-1/2 px-1 text-sm font-semibold text-red-400">{weakScore}/10</span></>}
              <p className="text-xs font-semibold uppercase tracking-wide text-red-400">ПОТРЕБУЄ УВАГИ</p>
              <p className="mt-1 text-lg font-semibold text-[var(--text-primary)]">{weakLabel}</p>
            </div>
          </div>
        ) : wheel.notes ? (
          <p className="mt-3 whitespace-pre-line text-sm text-[var(--text-muted)]">{wheel.notes}</p>
        ) : null}
        <div className="mt-5">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">РЕЗУЛЬТАТИ СФЕР ЖИТТЯ</h2>
          <ul className="space-y-1.5">
            {wheel.scores.map(score => {
              const category = WHEEL_CATEGORIES.find(item => item.id === score.categoryId)
              const barColor = score.score >= 8 ? 'bg-green-500' : score.score <= 4 ? 'bg-red-500' : score.score <= 5 ? 'bg-yellow-400' : 'bg-blue-500'
              return <li key={score.categoryId} data-wheel-score={score.categoryId} className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03]">
                <button type="button" aria-label={`${category?.nameUk}: ${score.score} з 10. Відкрити підказки`} onClick={event => { sphereTrigger.current = event.currentTarget; setSelectedSphere(score.categoryId) }} className="grid min-h-11 w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_2rem] items-center gap-2 rounded-xl px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]">
                <span className="min-w-0 text-sm text-[var(--text-primary)]">{category?.nameUk}</span>
                <div className="h-2 overflow-hidden rounded-full bg-white/10" role="meter" aria-label={category?.nameUk} aria-valuemin={0} aria-valuemax={10} aria-valuenow={score.score}>
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${score.score * 10}%` }} />
                </div>
                <span className="text-right text-sm font-semibold tabular-nums text-[var(--text-primary)]">{score.score}</span>
                </button>
              </li>
            })}
          </ul>
        </div>
        <WheelAnalysisCard parts={wheel.analysis ?? []} onOpenMap={() => navigate('/miniapp/tracker?panel=web-map')} />
        <button type="button" data-wheel-retake disabled={eligibility.isLoading} onClick={() => { if (eligibility.data?.eligibility === 'subscription_required') { navigate('/miniapp/profile?panel=subscription'); return } setWheelCheck(null); setWheelFormOpen(true) }} className="mt-4 min-h-11 w-full rounded-xl border border-[var(--border-accent)] bg-[rgba(var(--accent-rgb),0.12)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60">{WHEEL_TEXTS.retake.cta}</button>
        <button type="button" disabled={pdfStatus === 'loading'} onClick={() => void handlePreviewPdf(wheel.id, wheel.createdAt)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border-accent)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60">{pdfStatus === 'loading' ? 'ГОТУЄМО PDF…' : 'ПЕРЕГЛЯНУТИ PDF'}</button>
        {pdfStatus === 'forbidden' && <p role="alert" className="mt-2 text-sm text-[var(--text-muted)]">Завантаження PDF потребує доступу.</p>}
        {pdfStatus === 'unauthorized' && <p role="alert" className="mt-2 text-sm text-[var(--text-muted)]">Увійдіть, щоб завантажити PDF.</p>}
        {pdfStatus === 'error' && <p role="alert" className="mt-2 text-sm text-[var(--text-muted)]">Не вдалося завантажити PDF. Спробуйте ще раз.</p>}
        {sphereCategory && sphereScore && selectedSphere && <BaseModal isOpen onClose={closeSphere} fitVisualViewport containerClassName="z-[100] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" panelClassName="max-w-lg min-w-0 max-h-[80vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)] p-4 shadow-xl">
          <section role="dialog" aria-modal="true" aria-labelledby="wheel-sphere-title" className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h2 id="wheel-sphere-title" className="break-words text-lg font-semibold text-[var(--text-primary)]">{sphereCategory.nameUk}</h2><p className="mt-1 text-sm text-[var(--text-muted)]">Збережена оцінка: <strong>{sphereScore.score} / 10</strong></p></div>
              <button ref={sphereClose} type="button" aria-label="Закрити" onClick={closeSphere} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl leading-none text-white/70 transition hover:bg-white/[0.08] hover:text-white">×</button>
            </div>
            <p className={`mt-2 text-sm font-semibold ${sphereScore.score >= 8 ? 'text-green-400' : sphereScore.score <= 4 ? 'text-red-400' : sphereScore.score <= 5 ? 'text-yellow-400' : 'text-blue-400'}`}>За оцінкою: {sphereScore.score >= 8 ? 'висока оцінка' : sphereScore.score <= 4 ? 'потребує уваги' : sphereScore.score <= 5 ? 'варто підтримати' : 'помірна оцінка'}</p>
            <p className="mt-3 text-xs text-[var(--text-muted)]">Запитання для роздумів, а не збережені цілі чи дії.</p>
            <dl className="mt-3 space-y-3 text-sm text-[var(--text-secondary)]">
              {([
                ['Стан', `Що зараз відбувається у сфері ${sphereTopics[selectedSphere]}?`],
                ['Ціль', `Яких змін у сфері ${sphereTopics[selectedSphere]} ти прагнеш?`],
                ['Вибір', `На чому у сфері ${sphereTopics[selectedSphere]} варто зосередитись насамперед?`],
                ['Рішення', `Яке рішення щодо ${sphereTopics[selectedSphere]} буде для тебе посильним?`],
                ['Дія', `Який невеликий крок у сфері ${sphereTopics[selectedSphere]} можна зробити найближчим часом?`],
              ] as const).map(([stage, question]) => <div key={stage} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-3"><dt className="font-semibold text-[rgb(var(--accent-soft-rgb))]">{stage}</dt><dd className="mt-1 break-words">{question}</dd></div>)}
            </dl>
          </section>
        </BaseModal>}
      </section>}
    </div>
  }

  if (showingEntry) {
    const notFound = isError && error && 'status' in error && error.status === 404
    const events = data ? [
      { label: 'Відкрито інформацію про FOCUS', date: data.history.focusOpenedAt },
      { label: 'Зафіксовано оплату FOCUS', date: data.history.focusPaymentRecordedAt },
    ].filter((event): event is { label: string; date: string } => Boolean(event.date))
      .sort((a, b) => a.date.localeCompare(b.date)) : []
    return (
      <div className="space-y-4 px-4 pt-2 pb-4">
        <div className="sticky top-0 z-20 -mx-4 bg-[var(--bg-primary)] px-4 py-2"><button type="button" onClick={() => navigate('/miniapp/tracker')} className="flex items-center gap-2 text-xs font-semibold uppercase text-[var(--text-muted)]"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> ABSYSTEM</button></div>
        <header className="flex items-center gap-4 py-2">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--icon-bg)] text-[rgb(var(--accent-soft-rgb))]"><Sun className="h-7 w-7" aria-hidden="true" /></span>
          <div><h1 className="text-xl font-semibold text-[var(--text-primary)]">Точка запуску</h1><p className="mt-1 text-sm text-[var(--text-muted)]">Мій старт у STARWAY</p></div>
        </header>
        {appState !== 'authenticated' ? <p role="status">Для перегляду потрібен вхід.</p> : isLoading || isFetching ? <p role="status">Завантажуємо історію…</p> : notFound ? <p>Збережений результат тесту не знайдено.</p> : isError || !data ? <p role="alert">Не вдалося завантажити історію. Спробуйте пізніше.</p> : <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[linear-gradient(135deg,rgba(var(--accent-soft-rgb),0.13),var(--bg-secondary))] p-4">
            {data.history.status === 'completed' && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--semantic-success)] text-[var(--bg-primary)]"><Check className="h-5 w-5" aria-hidden="true" /></span>}
            <p className="text-sm font-semibold text-[var(--text-primary)]">{data.history.status === 'completed' ? 'Тест завершено' : data.history.status === 'active' ? 'Стартовий процес активний' : 'Статус тесту недоступний'}</p>
          </div>
          <nav aria-label="Розділи історії" className="flex gap-2 overflow-x-auto py-1 text-sm">
            {([['result', 'Мій результат'], ['answers', 'Відповіді'], ['history', 'Історія старту']] as const).map(([tab, label]) => <button key={tab} type="button" aria-pressed={entryTab === tab} onClick={() => setEntryTab(tab)} className={entryTab === tab ? 'whitespace-nowrap rounded-full bg-[rgb(var(--accent-soft-rgb))] px-4 py-2 font-semibold text-[var(--on-accent)]' : 'whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2 text-[var(--text-primary)]'}>{label}</button>)}
          </nav>
          {entryTab === 'result' && <>
          <section id="entry-result" tabIndex={-1} className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
            <p className="text-xs font-semibold text-[rgb(var(--accent-soft-rgb))]">ТВІЙ РЕЗУЛЬТАТ 8Q</p>
            {data.dominantBlock ? <><p className="mt-2 text-xl font-semibold">{DOMINANT_BLOCK_LABELS[data.dominantBlock]}</p>{data.currentResultDescription ? <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--icon-bg)] p-3"><h2 className="text-sm font-semibold">Що це означає для тебе</h2><p id="entry-interpretation" className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text-muted)]" style={interpretationExpanded ? undefined : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{data.currentResultDescription}</p><button type="button" aria-expanded={interpretationExpanded} aria-controls="entry-interpretation" onClick={() => setInterpretationExpanded(value => !value)} className="mt-3 text-xs font-semibold uppercase text-[rgb(var(--accent-soft-rgb))]">{interpretationExpanded ? 'ЗГОРНУТИ' : 'ЧИТАТИ ПОВНІСТЮ'}</button></div> : <p className="mt-2 text-sm text-[var(--text-muted)]">Опис результату недоступний.</p>}</> : <p className="mt-2 text-sm text-[var(--text-muted)]">Збережений тип результату недоступний.</p>}
          </section>
          <section aria-label="Шлях змін" className="liquid-glass rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
            <h2 className="text-sm font-semibold">ШЛЯХ ЗМІН</h2>
            <div className="mt-3 grid grid-cols-5 gap-1" aria-label="Етапи шляху змін">
              {journeyStages.map((stage, index) => <button key={stage.label} type="button" aria-pressed={journeyStage === index} onClick={() => setJourneyStage(index)} className={`min-h-11 min-w-0 break-words rounded-xl border px-1 text-[10px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${journeyStage === index ? 'border-[var(--border-accent)] bg-[var(--icon-bg)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)]'}`}>{stage.label}</button>)}
            </div>
            <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] p-3 text-sm" aria-live="polite">
              <p>{journeyStages[journeyStage].purpose}</p>
              <p className="mt-2 text-xs text-[var(--text-muted)]">{journeyStage === 0 && data.history.status === 'completed' ? 'Тест 8Q завершено' : 'Прогрес ще не підтверджено'}</p>
              {journeyStage === 0 && <a href="#entry-result" className="mt-3 inline-block font-semibold text-[rgb(var(--accent-soft-rgb))]">Переглянути результат 8Q</a>}
              {journeyStage === 1 && <button type="button" onClick={() => navigate('/miniapp/tracker?panel=web-map')} className="mt-3 min-h-11 font-semibold text-[rgb(var(--accent-soft-rgb))]">Відкрити цілі</button>}
              {journeyStage === 4 && <button type="button" onClick={() => openDailyCycle()} className="mt-3 min-h-11 font-semibold text-[rgb(var(--accent-soft-rgb))]">Відкрити щоденний цикл</button>}
            </div>
          </section>
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"><h2 className="text-sm font-semibold">Що показали твої відповіді</h2><p className="mt-2 text-sm text-[var(--text-muted)]">Аналіз збережених відповідей недоступний.</p></section>
          {data.dominantBlock && data.nextAction && <section className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"><h2 className="text-sm font-semibold">З чого варто почати</h2><p className="mt-2 text-sm text-[var(--text-muted)]">{data.nextAction}</p></section>}
          <p className="px-1 text-xs text-[var(--text-muted)]">Збережений звіт не підтверджено.</p>
          </>}
          {entryTab === 'history' && <section id="entry-history" className="flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"><Flag className="h-6 w-6 shrink-0 text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true" /><div><h2 className="font-semibold">Історія старту</h2>{events.length ? <ol className="mt-2 space-y-2">{events.map(event => <li key={event.label} className="text-sm">{event.label} · {new Date(event.date).toLocaleDateString('uk-UA')}</li>)}</ol> : <p className="mt-2 text-sm text-[var(--text-muted)]">Збережених подій не знайдено.</p>}</div></section>}
          {entryTab === 'answers' && <section id="entry-answers" className="rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Відповіді</h2><span className="text-sm text-[var(--text-muted)]">{data.history.answers.filter(answer => Boolean(answer.answerId)).length}/{TOTAL_BALLS}</span></div><p className="mt-1 text-xs text-[var(--text-muted)]">Формулювання з поточної версії тесту.</p>{data.history.answers.length ? <><ol className="mt-3 space-y-2">{data.history.answers.map((answer, index) => <li key={`${answer.questionId}-${index}`} className={index >= 4 && !showAllAnswers ? 'hidden sm:block' : ''}><button type="button" aria-expanded={expandedAnswer === answer.questionId} onClick={() => setExpandedAnswer(expandedAnswer === answer.questionId ? null : answer.questionId)} className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] p-3 text-left text-sm"><span className="text-[rgb(var(--accent-soft-rgb))]">{index + 1}</span><span className="min-w-0 flex-1">{answer.question ?? 'Питання недоступне'}</span><ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /></button>{expandedAnswer === answer.questionId && <p className="px-3 py-2 text-sm text-[var(--text-muted)]">{answer.answer ?? 'Відповідь недоступна'}</p>}</li>)}</ol>{data.history.answers.length > 4 && !showAllAnswers && <button type="button" onClick={() => setShowAllAnswers(true)} className="mt-3 text-xs font-semibold uppercase text-[rgb(var(--accent-soft-rgb))] sm:hidden">Показати решту</button>}</> : <p className="mt-2 text-sm text-[var(--text-muted)]">Збережені відповіді недоступні.</p>}</section>}
        </div>}
      </div>
    )
  }
  return (
    <div className="space-y-4 px-4 pt-2">
      <div className="sr-only">День {currentDay}</div>
      <header className="flex min-w-0 items-center gap-3 px-0.5">
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-[var(--border-accent)] bg-[var(--icon-bg)] text-[rgb(var(--accent-soft-rgb))]" aria-hidden="true">
          <Target className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold leading-tight text-[var(--text-primary)]">ABSYSTEM</h1>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Прогрес програми та ключові блоки</p>
        </div>
      </header>
      <MentorProgressContent compact onOpenDailyCycle={openDailyCycle} onOpenEntry={() => navigate('/miniapp/tracker?panel=entry')} onOpenWheel={() => navigate('/miniapp/tracker?panel=wheel')} onOpenWebMap={() => navigate('/miniapp/tracker?panel=web-map')} />

      {daySession && appState === 'authenticated' && userId && (
        <BaseModal
          isOpen
          onClose={closeDaySession}
          fitVisualViewport
          containerClassName="z-[100] p-3"
          panelClassName="flex max-h-full max-w-lg min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)]"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="day-session-title"
            className="flex min-h-0 min-w-0 flex-col overflow-hidden"
          >
            <header className="flex shrink-0 items-center gap-1 border-b border-[var(--border)] px-3 py-2">
              <h2 id="day-session-title" className="sr-only">Мій день</h2>
              <div
                ref={setDayToolbarTarget}
                data-day-toolbar-slot
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                aria-label="Закрити"
                onClick={closeDaySession}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 min-w-0 overflow-y-auto overscroll-contain px-3 pb-3">
              <DailyCycleFlow
                key={daySession}
                embedded
                initialSession={daySession}
                hideToolbarClose
                toolbarTarget={dayToolbarTarget}
                onClose={closeDaySession}
                onOpenMicroTasks={(dateKey) => {
                  closeDaySession()
                  navigate(dateKey
                    ? `${ROUTES.TASKS}?date=${encodeURIComponent(dateKey)}`
                    : ROUTES.TASKS)
                }}
              />
            </div>
          </section>
        </BaseModal>
      )}
    </div>
  )
}
