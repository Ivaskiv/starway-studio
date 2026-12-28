import { createClient } from 'redis'

type RuntimeRedisClient = ReturnType<typeof createClient>

let clientPromise: Promise<RuntimeRedisClient | null> | null = null

async function connectRedis(): Promise<RuntimeRedisClient | null> {
  const url = process.env.REDIS_URL?.trim()
  if (!url) return null

  const client = createClient({ url })
  client.on('error', (error) => {
    console.warn('[runtime-redis] connection error', {
      error: error instanceof Error ? error.message : String(error),
    })
  })

  await client.connect().catch(() => null)
  return client.isOpen ? client : null
}

export async function getRuntimeRedisClient(): Promise<RuntimeRedisClient | null> {
  if (!clientPromise) {
    clientPromise = connectRedis()
  }

  const client = await clientPromise.catch(() => null)
  if (!client?.isOpen) {
    clientPromise = null
    return null
  }

  return client
}

export async function runtimeRedisGet<T = string>(key: string): Promise<T | null> {
  const client = await getRuntimeRedisClient()
  if (!client) return null
  const value = await client.get(key).catch(() => null)
  return value as T | null
}

export async function runtimeRedisSet(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const client = await getRuntimeRedisClient()
  if (!client) return false
  await client.set(key, value, { EX: Math.max(1, ttlSeconds) }).catch(() => undefined)
  return true
}

/** Process-local NX locks used only while Redis is unavailable (local dev, Redis outage): key -> expiry (ms). */
const localNxLocks = new Map<string, number>()

function claimLocalNx(key: string, ttlSeconds: number, now = Date.now()): boolean {
  for (const [lockKey, expiresAt] of localNxLocks) {
    if (expiresAt <= now) localNxLocks.delete(lockKey)
  }
  if (localNxLocks.has(key)) return false
  localNxLocks.set(key, now + Math.max(1, ttlSeconds) * 1000)
  return true
}

/**
 * SET NX with TTL. Without Redis the lock falls back to this process only: returning false there
 * would read as "someone else holds the lock" and silently disable every guarded task.
 */
export async function runtimeRedisSetNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const client = await getRuntimeRedisClient()
  if (!client) return claimLocalNx(key, ttlSeconds)
  const response = await client.set(key, value, { NX: true, EX: Math.max(1, ttlSeconds) }).catch(() => null)
  return response === 'OK'
}

export async function runtimeRedisDel(key: string): Promise<void> {
  localNxLocks.delete(key)
  const client = await getRuntimeRedisClient()
  if (!client) return
  await client.del(key).catch(() => undefined)
}

export async function runtimeRedisIncrBy(key: string, ttlSeconds: number, increment = 1): Promise<number | null> {
  const client = await getRuntimeRedisClient()
  if (!client) return null
  const value = await client.incrBy(key, increment).catch(() => null)
  if (value !== null) {
    await client.expire(key, Math.max(1, ttlSeconds)).catch(() => undefined)
  }
  return value
}
