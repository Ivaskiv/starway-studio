import { useSendCoachQuestionMutation } from '@/features/web-map/services/web-map.api'
import type { ChatMessage } from '@/features/modules/types/modules.types'
import { Button, Textarea } from '@/ui'
import { useRef, useState } from 'react'

type CoachTabProps = { initialMessages?: ChatMessage[] }

export function CoachTab(_props: CoachTabProps) {
  const [input, setInput] = useState('')
  const [privacyConsent, setPrivacyConsent] = useState(false)
  const [aiConsent, setAiConsent] = useState(false)
  const [status, setStatus] = useState<'idle' | 'sent' | 'error' | 'unavailable'>('idle')
  const pending = useRef(false)
  const [send, { isLoading }] = useSendCoachQuestionMutation()

  const handleSend = async () => {
    const message = input.trim()
    if (!message || !privacyConsent || message.length > 2000 || pending.current) return
    pending.current = true
    setStatus('idle')
    try {
      await send({ message, aiConsent, privacyConsent }).unwrap()
      setInput('')
      setPrivacyConsent(false)
      setAiConsent(false)
      setStatus('sent')
    } catch (error) {
      const data = error && typeof error === 'object' && 'data' in error ? error.data : null
      setStatus(data && typeof data === 'object' && 'error' in data && data.error === 'coach_unavailable' ? 'unavailable' : 'error')
    } finally {
      pending.current = false
    }
  }

  return (
    <div className="space-y-3 pt-2">
      <Textarea aria-label="Повідомлення коучу" value={input} maxLength={2000} onChange={e => { setInput(e.target.value); setStatus('idle') }} />
      <label className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"><input type="checkbox" name="privacyConsent" className="mt-1 shrink-0" checked={privacyConsent} onChange={e => setPrivacyConsent(e.target.checked)} /> <span>Погоджуюсь з умовами приватності: моє ім’я та запитання побачать коуч і команда Starway, щоб підготувати відповідь.</span></label>
      <label className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"><input type="checkbox" name="aiConsent" className="mt-1 shrink-0" checked={aiConsent} onChange={e => setAiConsent(e.target.checked)} /> <span>Необов’язково: дозволяю передати моє запитання до OpenAI для автоматизованої підготовки чернетки, яку перегляне коуч.</span></label>
      <Button onClick={handleSend} loading={isLoading} disabled={isLoading || !input.trim() || !privacyConsent}>
        {isLoading ? 'НАДСИЛАННЯ…' : 'НАДІСЛАТИ'}
      </Button>
      {status === 'sent' && <p role="status">Твоє повідомлення надіслано коучу.</p>}
      {status === 'unavailable' && <p role="alert">Коуч зараз недоступний. Звернись до підтримки, щоб перевірити зв’язок із коучем.</p>}
      {status === 'error' && <p role="alert">Не вдалося надіслати повідомлення коучу. Спробуй ще раз.</p>}
    </div>
  )
}
