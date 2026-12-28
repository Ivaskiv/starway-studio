import { useState, type FormEvent } from 'react'

import { useSessionOrchestrator } from '@/features/auth/context/SessionOrchestratorContext'
import { useAttachEmailMutation } from '@/features/auth/services/auth.api'
import { BaseModal } from '@/features/modals/BaseModal'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** «Додати email» link with a centered modal; the same attach flow as the web cabinet. */
export default function MiniAppAddEmail({ label = 'Додати email' }: { label?: string }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [hint, setHint] = useState<string | null>(null)
  const { restoreSession } = useSessionOrchestrator()
  const [attachEmail, { isLoading }] = useAttachEmailMutation()

  const close = () => {
    setOpen(false)
    setHint(null)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const normalized = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(normalized)) {
      setHint('Перевір адресу: вона має виглядати як name@example.com')
      return
    }
    try {
      await attachEmail({ email: normalized }).unwrap()
      await restoreSession('manual')
      setEmail('')
      close()
    } catch (error) {
      const code = (error as { data?: { error?: string } })?.data?.error
      setHint(code === 'EMAIL_TAKEN' || code === 'email_exists' ? 'Цей email уже використовується іншим профілем' : 'Не вийшло зберегти. Спробуй ще раз трохи пізніше')
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-8 text-left text-sm font-medium text-[rgb(var(--accent-soft-rgb))]">
        {label}
      </button>
      <BaseModal
        isOpen={open}
        onClose={close}
        fitVisualViewport
        containerClassName="z-[1000] items-center justify-center p-4"
        panelClassName="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
      >
        <form onSubmit={submit} className="space-y-3" aria-label="Додати email">
          <h3 className="text-lg font-medium text-[var(--text-primary)]">Додай email</h3>
          <p className="text-sm text-[var(--text-secondary)]">Він потрібен, щоб ти міг відкрити свій кабінет і на сайті.</p>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="you@example.com"
            disabled={isLoading}
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none"
          />
          {hint ? <p className="text-xs text-[var(--text-muted)]">{hint}</p> : null}
          <button type="submit" disabled={isLoading} className="hero-cta-primary w-full rounded-2xl py-3 text-sm font-semibold disabled:opacity-60">
            {isLoading ? 'Зберігаємо…' : 'Зберегти'}
          </button>
          <button type="button" onClick={close} className="w-full py-2 text-sm text-[var(--text-secondary)]">
            Закрити
          </button>
        </form>
      </BaseModal>
    </>
  )
}
