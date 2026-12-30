import { useId } from 'react'

interface VegaMarkProps {
  size?: number
  className?: string
}

const BURST_ANGLES = Array.from({ length: 12 }, (_, index) => index * 30)
const SMALL_LIMIT_PX = 32

/** Guide mark: the star Vega as photographed. No background disc or border: a soft blue glow fades into whatever surface it sits on. */
export default function VegaMark({ size = 40, className }: VegaMarkProps) {
  const uid = useId().replace(/:/g, '')
  const id = (name: string) => `vega-${name}-${uid}`
  const url = (name: string) => `url(#${id(name)})`
  const detailed = size >= SMALL_LIMIT_PX

  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id('halo')} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#6aa6ff" stopOpacity="0.8" /><stop offset="0.45" stopColor="#2f6be0" stopOpacity="0.42" /><stop offset="1" stopColor="#1f4fc0" stopOpacity="0" /></radialGradient>
        <radialGradient id={id('glow')} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffffff" stopOpacity="1" /><stop offset="0.45" stopColor="#bcd9ff" stopOpacity="0.55" /><stop offset="1" stopColor="#9cc8ff" stopOpacity="0" /></radialGradient>
        <linearGradient id={id('v')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dff0ff" stopOpacity="0" /><stop offset="0.5" stopColor="#ffffff" stopOpacity="1" /><stop offset="1" stopColor="#dff0ff" stopOpacity="0" /></linearGradient>
        <linearGradient id={id('h')} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#dff0ff" stopOpacity="0" /><stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" /><stop offset="1" stopColor="#dff0ff" stopOpacity="0" /></linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={url('halo')} />
      <circle cx="32" cy="32" r="10" fill={url('glow')} />
      {detailed ? BURST_ANGLES.map((angle, index) => (
        <line key={angle} x1="32" y1="32" x2="32" y2={index % 2 === 0 ? 17 : 21} stroke="#dff0ff" strokeWidth="0.45" opacity="0.7" transform={`rotate(${angle} 32 32)`} />
      )) : null}
      <path d="M32 2 32.7 32 32 62 31.3 32Z" fill={url('v')} />
      <path d="M4 32 32 31.4 60 32 32 32.6Z" fill={url('h')} />
      <circle cx="32" cy="32" r="3.6" fill="#ffffff" opacity="0.5" />
      <circle cx="32" cy="32" r="2.1" fill="#ffffff" />
    </svg>
  )
}
