import VegaMark from '@/features/guide/VegaMark'

interface AvaHeadProps {
  width?: number
}

export function AvaHead({ width = 44 }: AvaHeadProps) {
  return <VegaMark size={width} className="ava-head" />
}
