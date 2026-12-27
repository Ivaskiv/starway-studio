import { startDnaQueueTelemetry } from '../core/dna/telemetry/dna.queue-telemetry.js'
import { startDnaQueueWorkers, stopDnaQueueWorkers } from '../core/dna/queues/dna.workers.js'
import { startScheduler, stopScheduler } from '../services/scheduler/index.js'

// Single owner of background startup. Both the standalone background entrypoint and
// the interactive entrypoint (EMBED_BACKGROUND_RUNTIME=true) must call these functions
// instead of starting individual workers, so there is one registration path.
export function isEmbeddedBackgroundEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.EMBED_BACKGROUND_RUNTIME === 'true'
}

export async function startBackgroundServices(): Promise<void> {
  startScheduler()
  startDnaQueueTelemetry()
  await startDnaQueueWorkers().catch((error: unknown) => {
    console.warn('⚠️ [DNA][queue] workers startup skipped', {
      error: error instanceof Error ? error.message : String(error),
    })
  })
}

export async function stopBackgroundServices(): Promise<void> {
  stopScheduler()
  await stopDnaQueueWorkers().catch(() => undefined)
}
