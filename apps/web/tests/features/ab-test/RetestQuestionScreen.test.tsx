// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/features/ab-test/hooks/useTest', () => ({
  useTest: vi.fn(),
}))

import { RetestQuestionScreen } from '@/features/ab-test/pages/TestPage'
import type { ComponentProps } from 'react'

type Props = ComponentProps<typeof RetestQuestionScreen>

const questions = Array.from({ length: 8 }, (_, i) => ({
  id: `q${i + 1}`,
  prompt: `Запитання ${i + 1}`,
  answers: [
    { id: 'state', text: 'Стан' },
    { id: 'action', text: 'Дія' },
  ],
}))

describe('Shared 8Q question screen', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  let props: Props

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)

    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    props = {
      questions,
      currentIndex: 0,
      totalQuestions: 8,
      currentBallIndex: 0,
      isResultView: false,
      currentQuestion: questions[0],
      selectedAnswerId: 'state',
      submitting: false,
      canAdvance: true,
      isLastQuestion: false,
      error: null,
      handleSelectAnswer: vi.fn(),
      handleBack: vi.fn(),
      handleNext: vi.fn(),
    }
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  async function render(overrides: Partial<Props> = {}) {
    await act(async () => {
      root.render(
        <RetestQuestionScreen {...props} {...overrides} />,
      )
    })
  }

  function button(selector: string) {
    const element = container.querySelector<HTMLButtonElement>(selector)
    expect(element).not.toBeNull()
    return element!
  }

  it('renders the saved question and selected answer', async () => {
    await render()

    expect(
      container.querySelector('.ab-test-question__title')?.textContent,
    ).toBe('Запитання 1')

    expect(
      container.querySelectorAll('.ab-test-progress__ball'),
    ).toHaveLength(8)

    expect(
      container.querySelector('.ab-test-answer[data-selected="true"]')?.textContent,
    ).toBe('Стан')
  })

  it('calls the answer handler with the selected answer ID', async () => {
    await render()

    const answers = container.querySelectorAll<HTMLButtonElement>(
      '.ab-test-answer',
    )

    await act(async () => answers[1].click())

    expect(props.handleSelectAnswer).toHaveBeenCalledWith('action')
  })

  it('blocks answer changes and navigation during persistence', async () => {
    await render({ submitting: true })

    const buttons = container.querySelectorAll<HTMLButtonElement>(
      '.ab-test-answer, .ab-test-nav-button',
    )

    expect(buttons).toHaveLength(4)

    for (const element of buttons) {
      expect(element.disabled).toBe(true)
      await act(async () => element.click())
    }

    expect(props.handleSelectAnswer).not.toHaveBeenCalled()
    expect(props.handleNext).not.toHaveBeenCalled()
    expect(props.handleBack).not.toHaveBeenCalled()
  })

  it('does not advance before a saved answer is available', async () => {
    await render({ canAdvance: false })

    const next = button('.ab-test-nav-button--next')

    expect(next.disabled).toBe(true)

    await act(async () => next.click())

    expect(props.handleNext).not.toHaveBeenCalled()
  })

  it('advances after confirmed persistence', async () => {
    await render()

    await act(async () => {
      button('.ab-test-nav-button--next').click()
    })

    expect(props.handleNext).toHaveBeenCalledOnce()
  })

  it('allows returning to a previous question', async () => {
    await render({
      currentIndex: 3,
      currentBallIndex: 3,
      currentQuestion: questions[3],
    })

    await act(async () => {
      button('.ab-test-nav-button--back').click()
    })

    expect(props.handleBack).toHaveBeenCalledOnce()
  })

  it('renders the completion CTA on the final question', async () => {
    await render({
      currentIndex: 7,
      currentBallIndex: 7,
      currentQuestion: questions[7],
      isLastQuestion: true,
    })

    const next = button('.ab-test-nav-button--next')

    expect(next.textContent?.trim()).toBe('РЕЗУЛЬТАТ')

    await act(async () => next.click())

    expect(props.handleNext).toHaveBeenCalledOnce()
  })

  it('displays the save error and blocks advancing', async () => {
    await render({
      error: 'Не вдалося зберегти відповідь',
      canAdvance: false,
    })

    expect(
      container.querySelector('.ab-test-inline-error')?.textContent,
    ).toBe('Не вдалося зберегти відповідь')

    expect(button('.ab-test-nav-button--next').disabled).toBe(true)
  })

  it('renders the centered step counter', async () => {
    await render({
      currentIndex: 3,
      currentBallIndex: 3,
      currentQuestion: questions[3],
    })

    const counter = container.querySelector(
      '[data-testid="ab-test-step-counter"]',
    )

    expect(counter?.getAttribute('aria-label')).toBe('Питання 4 з 8')

    const nav = container.querySelector('.ab-test-nav')

    expect(nav?.children).toHaveLength(3)
    expect(nav?.children[1]).toBe(counter)
  })

  it('uses compact embedded layout without duplicate question indicators', async () => {
    await render({ embedded: true })

    expect(container.querySelector('.ab-test-page')).toBeNull()
    expect(container.querySelector('.ab-test-page__frame')).toBeNull()
    expect(container.querySelector('.ab-test-shell')).toBeNull()

    expect(
      container.querySelector('.ab-test-shell__header')?.hasAttribute('hidden'),
    ).toBe(true)

    expect(
      container.querySelector('.ab-test-question__meta')?.hasAttribute('hidden'),
    ).toBe(true)

    expect(
      container.querySelectorAll('[data-testid="ab-test-step-counter"]'),
    ).toHaveLength(1)

    expect(container.querySelectorAll('.ab-test-answer')).toHaveLength(2)
  })

  it('preserves the original landing question layout', async () => {
    await render()

    expect(container.querySelector('.ab-test-page')).not.toBeNull()
    expect(container.querySelector('.ab-test-shell')).not.toBeNull()

    expect(
      container.querySelector('.ab-test-shell__header')?.hasAttribute('hidden'),
    ).toBe(false)
  })

  it('handles a missing question without crashing', async () => {
    await render({
      currentQuestion: null,
      canAdvance: false,
    })

    expect(
      container.querySelector('.ab-test-question'),
    ).toBeNull()

    expect(button('.ab-test-nav-button--next').disabled).toBe(true)
  })
})
