import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/db/client.js', () => ({ prisma: {} }))
import { buildGatewayPromptSources } from '@/modules/ai/gateway/runtime.js'

describe('instructions of the coach', () => {
  it.each(['mentor-agent-prompt', 'assistant-agent-prompt'])('%s is a coach instruction, not a developer document', id => {
    const source = buildGatewayPromptSources().find(item => item.id === id)
    const text = readFileSync(source!.filePath, 'utf8')
    expect(text).toContain('Dialogue rules for the app')
    expect(text).toContain('7333')
  })
})
