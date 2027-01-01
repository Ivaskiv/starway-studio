import { REPORT_ACTION_CLASS, REPORT_ACTION_SECONDARY_CLASS, SECTION_EYEBROW_CLASS } from '@/features/daily-cycle/types/reportsTab.constants'
import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline'
import { BaseModal } from '@/features/modals/BaseModal'
import { buildTelegramProfileLink } from '@/shared/telegram/telegramDeepLinks'

type Props = {
  pdfPreviewUrl: string
  pdfPreviewTitle: string
  onClose: () => void
  pdfDownloadFilename?: string
  iconClose?: boolean
  pdfBlob?: Blob
  onTelegramDownload?: () => Promise<string | undefined | void>
}

export function PdfPreviewPanel({ pdfPreviewUrl, pdfPreviewTitle, onClose, pdfDownloadFilename, iconClose = false, pdfBlob, onTelegramDownload }: Props) {
  const pagesRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null)
  const downloadUsed = useRef(false)
  const sending = useRef(false)
  const [delivery, setDelivery] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle')
  const [botUsername, setBotUsername] = useState<string | undefined>()
  const modalRef = useRef<HTMLDivElement>(null)
  const modalCloseRef = useRef<HTMLButtonElement>(null)
  const downloadButtonRef = useRef<HTMLButtonElement>(null)
  const telegramApp = typeof window === 'undefined' ? undefined : (window as typeof window & { Telegram?: { WebApp?: { platform?: string; initData?: string } } }).Telegram?.WebApp
  const telegramPlatform = telegramApp?.platform?.toLowerCase()
  // Telegram windows, desktop ones included, ignore or block blob downloads, so the bot delivers the file.
  const nativeTelegram = Boolean(pdfBlob && (telegramApp?.initData || telegramPlatform === 'macos' || telegramPlatform === 'ios'))

  useEffect(() => {
    if (delivery !== 'sent') return
    const previous = downloadButtonRef.current ?? document.activeElement as HTMLElement | null
    modalCloseRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setDelivery('idle'); return }
      if (event.key !== 'Tab') return
      const buttons = modalRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      if (!buttons?.length) return
      const first = buttons[0], last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); previous?.focus() }
  }, [delivery])

  useEffect(() => {
    if (!pdfBlob || nativeTelegram) return
    const url = URL.createObjectURL(pdfBlob)
    downloadUsed.current = false
    setDownloadUrl(url)
    return () => {
      if (downloadUsed.current) {
        const revoke = URL.revokeObjectURL.bind(URL)
        setTimeout(() => revoke(url), 60000)
      }
      else URL.revokeObjectURL(url)
    }
  }, [pdfBlob, nativeTelegram])

  useEffect(() => {
    const container = pagesRef.current
    if (!container) return
    let cancelled = false
    let activeRender: { cancel: () => void; promise: Promise<void> } | undefined
    let worker: Worker | undefined
    let pdfWorker: InstanceType<typeof pdfjs.PDFWorker>
    let task: ReturnType<typeof pdfjs.getDocument>
    try {
      worker = new PdfWorker()
      // PDF.js's published declaration incorrectly narrows `port` to null.
      pdfWorker = new pdfjs.PDFWorker({ port: worker as never })
      task = pdfjs.getDocument({ url: pdfPreviewUrl, worker: pdfWorker })
    } catch {
      worker?.terminate()
      setStatus('error')
      return
    }
    setStatus('loading')
    void (async () => {
      try {
        const pdf = await task.promise
        for (let number = 1; number <= pdf.numPages && !cancelled; number++) {
          const page = await pdf.getPage(number)
          if (cancelled) break
          const initial = page.getViewport({ scale: 1 })
          const width = Math.min(Math.max(container.clientWidth || 320, 200), 800)
          const scale = Math.min(width / initial.width, 2) * Math.min(window.devicePixelRatio || 1, 1.5)
          const viewport = page.getViewport({ scale })
          const canvas = document.createElement('canvas')
          canvas.setAttribute('aria-label', `Сторінка ${number}`)
          canvas.className = 'block h-auto max-w-full mx-auto'
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          canvas.style.width = `${Math.min(width, viewport.width)}px`
          container.appendChild(canvas)
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Canvas unavailable')
          activeRender = page.render({ canvasContext: context, viewport })
          await activeRender.promise
          page.cleanup()
        }
        if (!cancelled) setStatus('ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    })()
    return () => {
      cancelled = true
      activeRender?.cancel()
      void task.destroy().catch(() => {}).finally(() => { pdfWorker.destroy(); worker?.terminate() })
      container.querySelectorAll('canvas').forEach(canvas => { canvas.width = 0; canvas.height = 0 })
      container.replaceChildren()
    }
  }, [pdfPreviewUrl])

  return (
    <div className="dashboard-liquid-card--soft overflow-hidden">
      <div className={iconClose ? 'dashboard-liquid-edge--top relative flex flex-wrap items-center gap-4 px-5 py-4 pr-16' : 'dashboard-liquid-edge--top flex items-center justify-between gap-4 px-5 py-4'}>
        <div>
          <p className={SECTION_EYEBROW_CLASS}>PDF звіт</p>
          <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">{pdfPreviewTitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(!nativeTelegram || onTelegramDownload) && <button
            ref={downloadButtonRef}
            type="button"
            className={REPORT_ACTION_CLASS}
            disabled={status !== 'ready' || delivery === 'loading' || (!nativeTelegram && Boolean(pdfBlob && !downloadUrl))}
            onClick={() => {
              if (nativeTelegram && onTelegramDownload) {
                if (sending.current) return
                sending.current = true
                setDelivery('loading')
                void onTelegramDownload().then(username => { setBotUsername(typeof username === 'string' && /^[A-Za-z0-9_]{5,32}$/.test(username) ? username : undefined); setDelivery('sent') }, () => setDelivery('error')).finally(() => { sending.current = false })
                return
              }
              const anchor = document.createElement('a')
              anchor.href = downloadUrl ?? pdfPreviewUrl
              anchor.download = pdfDownloadFilename ?? `starway-report-${new Date().toISOString().slice(0, 10)}.pdf`
              downloadUsed.current = true
              document.body.appendChild(anchor)
              anchor.click()
              anchor.remove()
            }}
          >
            {delivery === 'loading' ? 'НАДСИЛАЄМО…' : nativeTelegram ? 'ОТРИМАТИ PDF У ЧАТ' : 'ЗАВАНТАЖИТИ PDF'}
          </button>}
          <button type="button" aria-label={iconClose ? 'Закрити' : undefined} className={iconClose ? 'absolute right-3 top-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl leading-none text-white/70 transition hover:bg-white/[0.08] hover:text-white' : REPORT_ACTION_SECONDARY_CLASS} onClick={onClose}>
            {iconClose ? '×' : 'ЗАКРИТИ'}
          </button>
        </div>
      </div>
      <BaseModal isOpen={delivery === 'sent'} onClose={() => setDelivery('idle')} fitVisualViewport containerClassName="pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" panelClassName="max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-primary)] p-6 text-[var(--text-primary)]">
        <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="wheel-pdf-success-title" className="relative max-h-[80vh] overflow-y-auto pr-12">
          <button ref={modalCloseRef} type="button" aria-label="Закрити" onClick={() => setDelivery('idle')} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-2xl leading-none">×</button>
          <h2 id="wheel-pdf-success-title" className="text-lg font-semibold">PDF ГОТОВИЙ</h2>
          <p className="mt-3 text-sm">Звіт «Колесо балансу» надіслано в особистий чат із ботом.</p>
          {botUsername && <button type="button" className={`${REPORT_ACTION_CLASS} mt-5`} onClick={() => {
            const url = buildTelegramProfileLink(botUsername)
            const app = (window as typeof window & { Telegram?: { WebApp?: { openTelegramLink?: (url: string) => void } } }).Telegram?.WebApp
            if (app?.openTelegramLink) app.openTelegramLink(url)
            else window.open(url, '_blank', 'noopener,noreferrer')
          }}>ПЕРЕЙТИ ДО БОТА</button>}
          <p className="mt-3 text-sm text-[var(--text-muted)]">У чаті натисніть на PDF, щоб відкрити або зберегти.</p>
        </div>
      </BaseModal>
      {delivery === 'error' && <p role="alert" className="px-5 py-2 text-sm">Не вдалося надіслати PDF. Спробуйте ще раз.</p>}
      {status === 'loading' && <p role="status" className="p-3">Завантажуємо PDF…</p>}
      {status === 'error' && <p role="alert" className="p-3">Не вдалося відкрити PDF.</p>}
      <div ref={pagesRef} aria-label={pdfPreviewTitle} className="space-y-3 bg-white p-3" />
    </div>
  )
}
