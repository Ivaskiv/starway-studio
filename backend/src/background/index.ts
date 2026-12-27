import { prisma } from '../db/client.js'
import { seedDefaultAvailability } from '../modules/zoom/index.js'
import { readCoachBotToken } from '../modules/telegram-mentor/runtime/botConfig.js'
import { startBackgroundServices, stopBackgroundServices } from '../runtime/backgroundServices.js'
import {
  connectDatabaseWithRetry,
  describeDatabaseTarget,
  loadRuntimeEnv,
  registerRuntimeProcessHandlers,
  runShutdownStep,
  safePrismaDisconnect,
  startRuntimeEventLoopMonitor,
} from '../runtime/runtimeBootstrap.js'

loadRuntimeEnv()

const stopEventLoopMonitor = startRuntimeEventLoopMonitor()
let isShuttingDown = false

function describeBackgroundRuntime() {
  return {
    runtime: 'background',
    env: process.env.NODE_ENV || 'development',
    schedulerEnabled: process.env.DISABLE_SCHEDULERS !== 'true',
    notificationWorkerEnabled: process.env.DISABLE_NOTIFICATION_JOB_WORKER !== 'true',
    runtimeOutboxWorkerEnabled: process.env.DISABLE_RUNTIME_OUTBOX_WORKER !== 'true',
    dnaQueueEnabled: process.env.DNA_DISTRIBUTED_QUEUE_ENABLED === 'true',
    telegramOwnership: 'interactive_only',
    coachBotConfigured: Boolean(readCoachBotToken()),
  }
}

async function bootstrap() {
  console.log('🚀 [runtime] background bootstrap starting', describeBackgroundRuntime())

  try {
    const databaseTarget = describeDatabaseTarget(process.env.DATABASE_URL?.trim())
    await connectDatabaseWithRetry()
    console.log('✅ Background runtime ready', {
      ...describeBackgroundRuntime(),
      dbHost: databaseTarget.host,
    })
  } catch (err: unknown) {
    console.error('❌ [BOOT] Background DB unavailable, runtime cannot continue', {
      target: describeDatabaseTarget(process.env.DATABASE_URL?.trim()),
      error: err instanceof Error ? err.message : err,
    })
    process.exit(1)
  }

  await startBackgroundServices()

  if (process.env.NODE_ENV !== 'production' && process.env.CANONICAL_DB !== 'true') {
    prisma.expert.findFirst().then((expert) => {
      if (expert) {
        seedDefaultAvailability(expert.id).catch(() => undefined)
      }
    }).catch(() => undefined)
  }
}

async function shutdown(signal: string) {
  if (isShuttingDown) {
    console.log(`[shutdown] ${signal} received again, background shutdown already in progress`)
    return
  }

  isShuttingDown = true
  console.log(`[shutdown] background ${signal}`)

  const forceKill = setTimeout(() => {
    console.error('⚠️ Forced background shutdown after timeout')
    process.exit(1)
  }, 5000).unref()

  try {
    await runShutdownStep('stop background services', stopBackgroundServices)

    await runShutdownStep('disconnect prisma', async () => {
      await safePrismaDisconnect(`background:${signal}`)
      console.log('🔌 Background database disconnected')
    })

    stopEventLoopMonitor?.()
    console.log('✅ Background shutdown complete')
    clearTimeout(forceKill)
    setImmediate(() => process.exit(0))
  } catch (error) {
    console.error('⚠️ Background shutdown error:', error)
    clearTimeout(forceKill)
    process.exit(1)
  }
}

registerRuntimeProcessHandlers(shutdown)
void bootstrap()
