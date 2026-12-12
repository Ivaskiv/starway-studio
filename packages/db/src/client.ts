import { createHash } from 'node:crypto'
import { parse as parseEnv } from 'dotenv'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '../generated/client/index.js'
import { requireVerifiedDatabaseTls } from './database-tls.js'

const currentFilePath = fileURLToPath(import.meta.url)
const currentDirPath = dirname(currentFilePath)
const backendEnvPath = resolve(currentDirPath, '../../../backend/.env')
const backendLocalEnvPath = resolve(currentDirPath, '../../../backend/.env.local')
const rootEnvPath = resolve(currentDirPath, '../../../.env')
const rootLocalEnvPath = resolve(currentDirPath, '../../../.env.local')

{
  const protectedKeys = new Set(Object.keys(process.env))
  const applyEnvFile = (path: string) => {
    if (!existsSync(path)) return

    const parsed = parseEnv(readFileSync(path))
    for (const [key, value] of Object.entries(parsed)) {
      if (protectedKeys.has(key)) continue
      process.env[key] = value
    }
  }

  applyEnvFile(rootEnvPath)
  applyEnvFile(rootLocalEnvPath)
  applyEnvFile(backendEnvPath)
  applyEnvFile(backendLocalEnvPath)
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}
const globalPrismaKeepAlive = globalThis as typeof globalThis & {
  __starwayDbKeepAliveInterval?: NodeJS.Timeout
}
const DB_FORENSIC_LOGGING = process.env.DB_FORENSIC_LOGGING === 'true'
const RUNTIME_APPLICATION_NAME = `starway-backend-${process.env.NODE_ENV ?? 'development'}-${process.pid}`
type PrismaErrorListenerClient = PrismaClient & {
  $on(event: 'error', callback: (event: { message: string }) => void): void
  $on(
    event: 'warn',
    callback: (event: { message: string }) => void
  ): void
  $on(
    event: 'query',
    callback: (event: { query: string; duration: number; target: string }) => void
  ): void
}
type ForensicQuerySnapshot = {
  at: string
  duration: number
  queryHash: string
}
const forensicQueryRingBuffer: ForensicQuerySnapshot[] = []

function ensureRuntimeApplicationName(url: URL): void {
  if (!url.searchParams.has('application_name')) {
    url.searchParams.set('application_name', RUNTIME_APPLICATION_NAME)
  }
}

function pushForensicQuerySnapshot(snapshot: ForensicQuerySnapshot): void {
  if (!DB_FORENSIC_LOGGING) {
    return
  }

  forensicQueryRingBuffer.push(snapshot)
  if (forensicQueryRingBuffer.length > 5) {
    forensicQueryRingBuffer.shift()
  }
}

function dumpForensicQuerySnapshots(source: string): void {
  if (!DB_FORENSIC_LOGGING) {
    return
  }

  console.warn('[DB_FORENSIC_LAST_QUERIES]', JSON.stringify({
    source,
    lastQueries: forensicQueryRingBuffer,
  }))
}

function normalizeDatabaseUrl(input: string | undefined): string | undefined {
  const raw = requireVerifiedDatabaseTls(input)
  if (!raw) {
    return undefined
  }

  try {
    const url = new URL(raw)
    ensureRuntimeApplicationName(url)
    if (url.hostname.includes('pooler.supabase.com')) {
      url.searchParams.set('pgbouncer', 'true')
      url.searchParams.set(
        'connection_limit',
        getConfiguredPoolLimit({
          url,
          envKey: 'PRISMA_POOL_CONNECTION_LIMIT',
          fallback: '10',
        })
      )
      return url.toString()
    }
  } catch {
    return raw
  }

  return raw
}

function getConfiguredPoolLimit(input: {
  url: URL
  envKey: string
  fallback: string
}): string {
  const configured = process.env[input.envKey]?.trim() || input.fallback
  const parsed = Number.parseInt(configured, 10)

  if (!Number.isFinite(parsed) || parsed < 1) {
    return input.fallback
  }

  // Keep pool sizes conservative by default to avoid exhausting Postgres slots
  // across multiple backend instances while still allowing normal request parallelism.
  if (input.url.hostname.includes('pooler.supabase.com')) {
    return String(Math.min(parsed, 10))
  }

  return String(Math.min(parsed, 5))
}

function shouldInjectSupabasePassword(url: URL, raw: string): boolean {
  if (raw.includes('${SUPABASE_DB_PASSWORD}')) {
    return true
  }

  return (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('pooler.supabase.com')
  )
}

function resolveSupabasePassword(input: string | undefined): string | undefined {
  const raw = String(input ?? '').trim()
  if (!raw) {
    return undefined
  }

  const password = process.env.SUPABASE_DB_PASSWORD?.trim()
  if (!password) {
    return normalizeDatabaseUrl(raw)
  }

  try {
    const url = new URL(raw)
    if (!shouldInjectSupabasePassword(url, raw)) {
      return normalizeDatabaseUrl(raw)
    }
    url.password = password
    return normalizeDatabaseUrl(url.toString())
  } catch {
    if (!raw.includes('${SUPABASE_DB_PASSWORD}')) {
      return normalizeDatabaseUrl(raw)
    }

    return normalizeDatabaseUrl(raw.replace(/\$\{SUPABASE_DB_PASSWORD\}/g, password))
  }
}

function applyRuntimePoolLimit(input: string | undefined): string | undefined {
  const raw = String(input ?? '').trim()
  if (!raw) {
    return undefined
  }

  try {
    const url = new URL(raw)
    ensureRuntimeApplicationName(url)
    if (!url.searchParams.has('connection_limit')) {
      const envKey = url.hostname.includes('pooler.supabase.com')
        ? 'PRISMA_POOL_CONNECTION_LIMIT'
        : 'PRISMA_DIRECT_CONNECTION_LIMIT'
      const fallback = url.hostname.includes('pooler.supabase.com') ? '5' : '1'
      url.searchParams.set(
        'connection_limit',
        getConfiguredPoolLimit({ url, envKey, fallback })
      )
    }
    return url.toString()
  } catch {
    return raw
  }
}

const databaseUrl = applyRuntimePoolLimit(
  resolveSupabasePassword(process.env.DATABASE_URL)
)
const directUrl = applyRuntimePoolLimit(
  resolveSupabasePassword(process.env.DIRECT_URL)
)

function selectRuntimeDatabaseUrl(): string | undefined {
  if (process.env.NODE_ENV === 'development') {
    if (!directUrl) {
      throw new Error(
        '[db] DIRECT_URL must be configured for local development; refusing pooler fallback'
      )
    }

    return directUrl
  }

  return databaseUrl ?? directUrl
}

const runtimeDatabaseUrl = selectRuntimeDatabaseUrl()
const runtimeDatabaseSource =
  process.env.NODE_ENV === 'development'
    ? 'direct'
    : databaseUrl
      ? 'database'
      : directUrl
        ? 'direct'
        : 'unconfigured'

export type RuntimePrismaDatasourceTarget = {
  configured: boolean
  source: 'database' | 'direct' | 'unconfigured'
  host: string
  port: string
}

/**
 * Reports the exact datasource URL passed to the Prisma singleton without
 * exposing credentials or query parameters. Runtime health must not infer this
 * from DATABASE_URL because development intentionally selects DIRECT_URL.
 */
export function getRuntimePrismaDatasourceTarget(): RuntimePrismaDatasourceTarget {
  if (!runtimeDatabaseUrl) {
    return {
      configured: false,
      source: 'unconfigured',
      host: 'missing',
      port: 'missing',
    }
  }

  try {
    const url = new URL(runtimeDatabaseUrl)
    return {
      configured: true,
      source: runtimeDatabaseSource,
      host: url.hostname || 'unknown',
      port: url.port || 'default',
    }
  } catch {
    return {
      configured: true,
      source: runtimeDatabaseSource,
      host: 'invalid-url',
      port: 'invalid-url',
    }
  }
}

if (databaseUrl) {
  process.env.DATABASE_URL = databaseUrl
}
if (directUrl) {
  process.env.DIRECT_URL = directUrl
}

function isRecoverableConnectionMessage(message: string): boolean {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('error in postgresql connection') ||
    normalized.includes('connection closed') ||
    normalized.includes('kind: closed') ||
    normalized.includes('server closed the connection')
  )
}

const prismaClientSingleton = () =>
  new PrismaClient({
    log: DB_FORENSIC_LOGGING
      ? [
          { emit: 'event', level: 'query' },
          { emit: 'event', level: 'warn' },
          { emit: 'event', level: 'error' },
        ]
      : ['error'],
    datasources: {
      db: {
        url: runtimeDatabaseUrl,
      },
    },
  })

export const prisma = globalForPrisma.prisma ?? prismaClientSingleton()

type PendingForensicOperation = {
  kind: 'query' | 'transaction'
  operation: string
  startedAt: number
  inTransaction?: boolean
  phase?: 'waiting' | 'running'
  callsite?: string
}

function safeApplicationName(value: string | null): string {
  return value && /^starway-backend-(?:development|production|test)-[0-9]+$/.test(value) ? value : 'custom-or-unavailable'
}

if (DB_FORENSIC_LOGGING) {
  const pending = new Map<number, PendingForensicOperation>()
  const reportedErrors = new WeakSet<object>()
  let nextOperationId = 0
  const reportPoolTimeout = (error: unknown) => {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2024' || reportedErrors.has(error)) return
    reportedErrors.add(error)
    const now = Date.now()
    let appName: string | null = null
    try { appName = runtimeDatabaseUrl ? new URL(runtimeDatabaseUrl).searchParams.get('application_name') : null } catch { /* Invalid datasource is reported without its contents. */ }
    const entry = process.argv[1] ?? ''
    const runtime = /(?:^|\/)background\//.test(entry) ? 'background'
      : /(?:^|\/)interactive\//.test(entry) || /(?:^|\/)src\/index\.[cm]?[jt]s$/.test(entry) ? 'interactive' : 'other'
    const operations = [...pending.values()].sort((a, b) => a.startedAt - b.startedAt)
    console.warn('[DB_FORENSIC_P2024]', JSON.stringify({
      at: new Date(now).toISOString(), processId: process.pid, runtime,
      applicationName: safeApplicationName(appName), datasource: runtimeDatabaseSource,
      pendingCount: operations.length,
      pending: operations.slice(0, 50).map(({ startedAt, ...operation }) => ({
        ...operation, startedAt: new Date(startedAt).toISOString(), elapsedMs: now - startedAt,
      })),
    }))
    dumpForensicQuerySnapshots('P2024')
    // Do not open another connection while diagnosing connection exhaustion.
  }

  prisma.$use(async (params, next) => {
    const id = ++nextOperationId
    pending.set(id, { kind: 'query', operation: `${params.model ?? 'raw'}.${params.action}`, startedAt: Date.now(), inTransaction: params.runInTransaction })
    try {
      return await next(params)
    } catch (error) {
      reportPoolTimeout(error)
      throw error
    } finally {
      pending.delete(id)
    }
  })

  const originalTransaction = prisma.$transaction.bind(prisma)
  prisma.$transaction = ((...args: unknown[]) => {
    const id = ++nextOperationId
    const callsite = new Error().stack?.split('\n').map((line) => line.match(/(?:backend\/src|packages\/db\/src)\/[a-zA-Z0-9_./-]+:\d+:\d+/)?.[0]).find(Boolean)
    const operation: PendingForensicOperation = { kind: 'transaction', operation: typeof args[0] === 'function' ? 'interactive' : 'batch', startedAt: Date.now(), phase: 'waiting', callsite }
    pending.set(id, operation)
    if (typeof args[0] === 'function') {
      const callback = args[0]
      args[0] = (...callbackArgs: unknown[]) => {
        operation.phase = 'running'
        return Reflect.apply(callback, undefined, callbackArgs)
      }
    }
    try {
      return Promise.resolve(Reflect.apply(originalTransaction, prisma, args)).catch((error: unknown) => {
        reportPoolTimeout(error)
        throw error
      }).finally(() => pending.delete(id))
    } catch (error) {
      reportPoolTimeout(error)
      pending.delete(id)
      throw error
    }
  }) as typeof prisma.$transaction

  ;(prisma as PrismaErrorListenerClient).$on('query', (event) => {
    if (event.duration <= 500) {
      return
    }

    const snapshot = {
      at: new Date().toISOString(),
      duration: event.duration,
      queryHash: createHash('md5').update(event.query).digest('hex'),
    }
    pushForensicQuerySnapshot(snapshot)
    console.warn('[DB_SLOW_QUERY]', snapshot)
  })

  ;(prisma as PrismaErrorListenerClient).$on('warn', (event) => {
    console.warn('[PRISMA_WARN]', event.message)
  })
}

;(prisma as PrismaErrorListenerClient).$on('error', (event) => {
  if (DB_FORENSIC_LOGGING && isRecoverableConnectionMessage(event.message)) {
    dumpForensicQuerySnapshots('prisma_error_event')
  }
  if (isRecoverableConnectionMessage(event.message)) {
    return
  }
  console.error('prisma:error', event.message)
})

if (!globalPrismaKeepAlive.__starwayDbKeepAliveInterval) {
  globalPrismaKeepAlive.__starwayDbKeepAliveInterval = setInterval(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`
    } catch {
      // reconnect automatically on the next query
    }
  }, 4 * 60 * 1000)

  globalPrismaKeepAlive.__starwayDbKeepAliveInterval.unref?.()
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}

if (!databaseUrl) {
  console.warn('[db] DATABASE_URL is not configured; Prisma will remain unavailable until env is loaded correctly')
}

function isPrismaP1001(error: unknown): error is { code: string } {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P1001'
}

function isRecoverableConnectionError(error: unknown): boolean {
  if (isPrismaP1001(error)) {
    return true
  }

  if (!(error instanceof Error)) {
    return false
  }

  return isRecoverableConnectionMessage(error.message)
}

export async function ensureDbConnected(): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch (error) {
    console.warn('[prisma] connection check failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 1000,
): Promise<T> {
  for (let index = 0; index < retries; index += 1) {
    try {
      return await fn()
    } catch (error: unknown) {
      if (isRecoverableConnectionError(error) && index < retries - 1) {
        dumpForensicQuerySnapshots('withRetry_recoverable_connection_error')
        await new Promise<void>(resolve => setTimeout(resolve, delayMs * (index + 1)))
        continue
      }

      throw error
    }
  }

  throw new Error('withRetry exhausted')
}
