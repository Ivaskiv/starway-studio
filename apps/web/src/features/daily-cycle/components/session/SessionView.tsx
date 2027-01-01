import type { MotionProps } from 'framer-motion'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2 } from 'lucide-react'
import type { ComponentPropsWithoutRef, ComponentType } from 'react'

import BottomNavBar from '@/features/dashboard/components/BottomNavBar'

import QuestionCard, { type SessionQuestion } from './QuestionCard'
import SessionHeader from './SessionHeader'

type MotionDivProps = ComponentPropsWithoutRef<'div'> & MotionProps
const MotionDiv = motion.div as ComponentType<MotionDivProps>

interface SessionViewProps {
  session: 'morning' | 'evening'
  dayNumber: number
  displayDate?: string
  recoveryLabel?: string | null
  current: number
  total: number
  progress: number
  question: SessionQuestion
  answer: string
  isLast: boolean
  isSubmitting: boolean
  embedded?: boolean
  errorMessage?: string | null
  loadingMessage?: string | null
  focusAnswer?: boolean
  onAnswerChange: (value: string) => void
  onAnswerBlur?: () => void
  onNext: () => void
  onBack: () => void
}

const PROGRESS_WIDTH = [
  'w-0',
  'w-[10%]',
  'w-[20%]',
  'w-[30%]',
  'w-[40%]',
  'w-[50%]',
  'w-[60%]',
  'w-[70%]',
  'w-[80%]',
  'w-[90%]',
  'w-full',
] as const

export function SessionView({
  session,
  dayNumber,
  displayDate,
  recoveryLabel,
  current,
  total,
  progress,
  question,
  answer,
  isLast,
  isSubmitting,
  embedded = false,
  errorMessage,
  loadingMessage,
  focusAnswer,
  onAnswerChange,
  onAnswerBlur,
  onNext,
  onBack,
}: SessionViewProps) {
  const widthClass = PROGRESS_WIDTH[Math.max(0, Math.min(10, Math.round(progress / 10)))]
  const canProceed = answer.trim().length > 0

  return (
    <div className={embedded ? 'min-w-0 space-y-3' : 'mx-auto max-w-3xl min-w-0 space-y-3'}>
      <SessionHeader
        session={session}
        dayNumber={dayNumber}
        displayDate={displayDate}
        recoveryLabel={recoveryLabel}
        current={current}
        total={total}
        progress={progress}
      />

      <AnimatePresence mode="wait">
        <MotionDiv
          key={question.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
        >
          <QuestionCard
            question={question}
            value={answer}
            onChange={onAnswerChange}
            onBlur={onAnswerBlur}
            onSubmit={onNext}
            focusAnswer={focusAnswer}
          />
          {errorMessage ? (
            <div className="mt-3 px-1 py-1">
              <p className="text-xs font-medium text-[rgb(248,113,113)]">
                {errorMessage}
              </p>
            </div>
          ) : null}
          {isSubmitting && loadingMessage ? (
            <div className="mt-3 px-1 py-1">
              <p className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {loadingMessage}
              </p>
            </div>
          ) : null}
        </MotionDiv>
      </AnimatePresence>

      <div className="space-y-2">
      <div role="progressbar" aria-label="Прогрес сесії" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, progress))} className="mt-3 h-1.5 rounded-full bg-white/8">
        <div className={`h-full rounded-full bg-[rgb(var(--accent-soft-rgb))] transition-all duration-300 ${widthClass}`} />
      </div>
      </div>

      <BottomNavBar
        backLabel="НАЗАД"
        centerText={`КРОК ${current} З ${total}`}
        appearance="daily-cycle"
        nextLabel={
          isSubmitting
            ? (loadingMessage ?? 'ЗБЕРІГАЄМО…')
            : isLast
              ? 'ЗБЕРЕГТИ'
              : 'ДАЛІ'
        }
        nextDisabled={!canProceed || isSubmitting}
        onNext={onNext}
        onBack={onBack}
      />
    </div>
  )
}

export type { SessionQuestion }

export default SessionView
