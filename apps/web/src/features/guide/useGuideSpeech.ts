import { useCallback, useEffect, useState } from 'react'

const LANG_PREFIX = 'uk'

function findVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined
  return window.speechSynthesis.getVoices().find(voice => voice.lang.toLowerCase().startsWith(LANG_PREFIX))
}

/** Reads a guide line with the device voice. `canSpeak` is false when the device has no Ukrainian voice: then no button is shown. */
export function useGuideSpeech() {
  const [canSpeak, setCanSpeak] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined
    const synth = window.speechSynthesis
    const update = () => setCanSpeak(Boolean(findVoice()))
    update()
    synth.addEventListener('voiceschanged', update)
    return () => {
      synth.removeEventListener('voiceschanged', update)
      synth.cancel()
    }
  }, [])

  const stop = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    setSpeaking(false)
  }, [])

  const speak = useCallback((text: string) => {
    const voice = findVoice()
    if (!voice) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = voice.lang
    utterance.voice = voice
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }, [])

  return { canSpeak, speaking, speak, stop }
}
