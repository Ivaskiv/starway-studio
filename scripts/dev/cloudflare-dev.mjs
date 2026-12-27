import { execFile, spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const rootDir = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const envPath = resolve(rootDir, 'backend/.env.local')

const localBackendOrigin = 'http://127.0.0.1:3001'
const localWebOrigin = 'http://127.0.0.1:5173'
const wayforpayCallbackPath = '/api/subscriptions/payments/wayforpay/callback'
const adminStudioProofPath = '/app/dashboard/admin/studio?tab=agents&item=agents.overview'

const tunnelUrlTimeoutMs = 30_000
const healthTimeoutMs = 120_000
const healthPollMs = 1_000
const shutdownGraceMs = 2_000
const proofPasses = 3

let tunnel = null
let dev = null
let stopping = false
let tunnelOutput = ''
let tunnelUrl = null
let readyPublished = false
let tunnelFailureCount = 0

const managedEnvKeys = [
  'PUBLIC_API_URL',
  'PUBLIC_FRONTEND_URL',
  'TELEGRAM_PUBLIC_FRONTEND_URL',
  'TELEGRAM_WEBAPP_BASE_URL',
  'WAYFORPAY_CALLBACK_URL',
]

function sleep(ms) {
  return new Promise(resolveSleep => setTimeout(resolveSleep, ms))
}

function normalizeUrl(value) {
  return String(value).trim().replace(/\/+$/, '')
}

export function buildCloudflareDevEnvUpdates(publicUrl) {
  const normalized = normalizeUrl(publicUrl)

  return {
    PUBLIC_API_URL: normalized,
    PUBLIC_FRONTEND_URL: normalized,
    TELEGRAM_PUBLIC_FRONTEND_URL: normalized,
    TELEGRAM_WEBAPP_BASE_URL: normalized,
    WAYFORPAY_CALLBACK_URL: `${normalized}${wayforpayCallbackPath}`,
  }
}

async function updateLocalEnv(publicUrl) {
  let content = await readFile(envPath, 'utf8').catch(() => '')
  const updates = buildCloudflareDevEnvUpdates(publicUrl)

  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}=${value}`
    const pattern = new RegExp(`^${key}=.*$`, 'm')

    content = pattern.test(content)
      ? content.replace(pattern, line)
      : `${content.trimEnd()}\n${line}\n`
  }

  await writeFile(envPath, content)
}

export function buildCloudflareDevChildEnv(publicUrl, currentEnv = process.env) {
  const nextEnv = { ...currentEnv }

  for (const key of managedEnvKeys) {
    delete nextEnv[key]
  }

  return {
    ...nextEnv,
    ...buildCloudflareDevEnvUpdates(publicUrl),
    // Vite takes server.origin from VITE_DEV_TUNNEL_URL when USE_NGROK=true. A stale
    // ngrok/devtunnel origin from an env file would make the Mini App load assets
    // from a dead host, so the cloudflare runtime always disables it explicitly.
    USE_NGROK: 'false',
    VITE_DEV_TUNNEL_URL: '',
  }
}

export function extractPublicUrl(text) {
  const matches = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi) ?? []
  return matches.find(url => !url.includes('https://api.trycloudflare.com')) ?? null
}

function isTunnelFailureLine(line) {
  return (
    line.includes('failed to serve tunnel connection') ||
    line.includes('Serve tunnel error') ||
    line.includes('Connection terminated') ||
    line.includes('control stream') ||
    line.includes('no more connections active and exiting')
  )
}

export function classifyCloudflareProcessExit({ stopping, readyPublished }) {
  if (stopping) {
    return 'ignore'
  }

  return 'shutdown'
}

async function runCommand(command, args, { allowNonZero = false } = {}) {
  try {
    const result = await execFileAsync(command, args, {
      cwd: rootDir,
      encoding: 'utf8',
    })

    return {
      code: 0,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
    }
  } catch (error) {
    const code = typeof error?.code === 'number' ? error.code : 1
    if (allowNonZero) {
      return {
        code,
        stdout: typeof error?.stdout === 'string' ? error.stdout : '',
        stderr: typeof error?.stderr === 'string' ? error.stderr : '',
      }
    }

    throw error
  }
}

async function listPortPids(port) {
  const result = await runCommand('lsof', ['-ti', `:${port}`], { allowNonZero: true })
  if (result.code !== 0 && result.code !== 1) {
    throw new Error(`lsof failed for :${port}`)
  }

  return result.stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
}

async function killPids(signal, pids) {
  if (pids.length === 0) return
  await runCommand('kill', [`-${signal}`, ...pids], { allowNonZero: true })
}

async function listStaleDevSupervisorPids() {
  const result = await runCommand('ps', ['-ax', '-o', 'pid=,command='])
  const pids = []

  for (const rawLine of result.stdout.split(/\r?\n/)) {
    const match = rawLine.trim().match(/^(\d+)\s+(.+)$/)
    if (!match) continue

    const [, pid, command] = match
    if (
      command.includes(rootDir)
      && command.includes('concurrently')
      && command.includes('pnpm -s --dir backend dev')
    ) {
      pids.push(pid)
    }
  }

  return pids
}

async function cleanupStaleProcesses() {
  const staleSupervisorPids = await listStaleDevSupervisorPids()
  if (staleSupervisorPids.length > 0) {
    await killPids('TERM', staleSupervisorPids)
    await sleep(shutdownGraceMs)
    await killPids('KILL', await listStaleDevSupervisorPids())
  }

  const stalePortPids = Array.from(new Set([
    ...(await listPortPids(3001)),
    ...(await listPortPids(5173)),
  ]))

  if (stalePortPids.length > 0) {
    await killPids('TERM', stalePortPids)
    await sleep(shutdownGraceMs)

    const remainingPortPids = Array.from(new Set([
      ...(await listPortPids(3001)),
      ...(await listPortPids(5173)),
    ]))

    if (remainingPortPids.length > 0) {
      await killPids('KILL', remainingPortPids)
    }
  }

  await runCommand('pkill', ['-TERM', 'cloudflared'], { allowNonZero: true })
  await sleep(500)
  await runCommand('pkill', ['-KILL', 'cloudflared'], { allowNonZero: true })
}

function shutdown(code) {
  if (stopping) return
  stopping = true

  dev?.kill('SIGTERM')
  tunnel?.kill('SIGTERM')

  setTimeout(() => process.exit(code), 500)
}

process.once('SIGINT', () => shutdown(0))
process.once('SIGTERM', () => shutdown(0))

function startDev(publicUrl) {
  dev = spawn('pnpm', ['dev'], {
    cwd: rootDir,
    stdio: 'inherit',
    env: buildCloudflareDevChildEnv(publicUrl),
  })

  dev.once('exit', code => shutdown(code ?? 0))
  dev.once('error', error => {
    console.error(`[DEV] failed to start: ${error.message}`)
    shutdown(1)
  })
}

/**
 * The backend initializes Telegram WebApp menus during startup. Keep the
 * public tunnel URL and generated child environment ahead of that boundary.
 */
export async function startRuntimeAfterTunnelReady({
  startTunnelFn = startTunnel,
  waitForTunnelUrlFn = waitForTunnelUrl,
  updateLocalEnvFn = updateLocalEnv,
  startDevFn = startDev,
} = {}) {
  startTunnelFn()
  const publicUrl = await waitForTunnelUrlFn()
  await updateLocalEnvFn(publicUrl)
  startDevFn(publicUrl)
  return publicUrl
}

export async function waitForHttpOk(url, label, options = {}) {
  const timeoutMs = options.timeoutMs ?? healthTimeoutMs
  const passes = options.passes ?? 1
  const startedAt = Date.now()
  const fetchFn = options.fetchFn ?? fetch
  let lastResult = 'no response'

  for (let successCount = 0; successCount < passes;) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`${label} did not become healthy at ${url}: ${lastResult}`)
    }

    try {
      const response = await fetchFn(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(Math.max(1, timeoutMs - (Date.now() - startedAt))),
      })
      lastResult = `HTTP ${response.status}`

      if (response.ok || (response.status >= 300 && response.status < 400)) {
        successCount += 1
        if (successCount >= passes) {
          return
        }
        await sleep(500)
        continue
      }
    } catch (error) {
      lastResult = error instanceof Error ? error.message : String(error)
    }

    successCount = 0
    await sleep(healthPollMs)
  }
}

function handleTunnelOutput(chunk, destination) {
  const text = String(chunk)
  tunnelOutput = `${tunnelOutput}${text}`.slice(-20_000)

  const lines = text.split(/\r?\n/).filter(Boolean)
  for (const line of lines) {
    const publicUrlFromLine = extractPublicUrl(line)
    if (publicUrlFromLine) {
      const normalized = normalizeUrl(publicUrlFromLine)
      if (tunnelUrl && tunnelUrl !== normalized) {
        console.error('[CLOUDFLARE] tunnel URL changed unexpectedly', {
          previous: tunnelUrl,
          next: normalized,
        })
        shutdown(1)
        return
      }
      tunnelUrl = normalized
      continue
    }

    if (!stopping && isTunnelFailureLine(line)) {
      tunnelFailureCount += 1
      destination.write(`${line}\n`)

      if (!readyPublished && tunnelFailureCount >= 3) {
        console.error('[CLOUDFLARE] repeated tunnel instability detected before readiness')
        shutdown(1)
      }
      continue
    }

    if (!stopping && /(ERR |WARN )/.test(line)) {
      destination.write(`${line}\n`)
    }
  }
}

async function waitForTunnelUrl() {
  const startedAt = Date.now()

  while (Date.now() - startedAt < tunnelUrlTimeoutMs) {
    if (tunnelUrl) {
      return tunnelUrl
    }

    if (tunnel?.exitCode != null) {
      throw new Error('cloudflared exited before publishing a tunnel URL')
    }

    await sleep(250)
  }

  throw new Error('cloudflared did not publish a tunnel URL within 30s')
}

function startTunnel() {
  tunnel = spawn(
    'cloudflared',
    ['tunnel', '--url', localWebOrigin, '--no-autoupdate', '--protocol', 'http2'],
    {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  tunnel.stdout.on('data', chunk => handleTunnelOutput(chunk, process.stdout))
  tunnel.stderr.on('data', chunk => handleTunnelOutput(chunk, process.stderr))
  tunnel.once('exit', code => {
    const action = classifyCloudflareProcessExit({ stopping, readyPublished })
    if (action === 'ignore') return

    if (action === 'shutdown') {
      console.error(`[CLOUDFLARE] exited before readiness with code=${code ?? 'null'}`)
      shutdown(code ?? 1)
      return
    }

    console.error(`[CLOUDFLARE] exited after readiness with code=${code ?? 'null'}; shutting down invalid local runtime`)
    shutdown(1)
  })
  tunnel.once('error', error => {
    console.error(`[CLOUDFLARE] failed to start: ${error.message}`)
    shutdown(1)
  })
}

export async function publishReady(publicUrl, options = {}) {
  const waitForHttpOkFn = options.waitForHttpOkFn ?? waitForHttpOk
  const sleepFn = options.sleepFn ?? sleep
  const warnFn = options.warnFn ?? console.warn
  await waitForHttpOkFn(`${localBackendOrigin}/health`, 'backend health')
  await waitForHttpOkFn(`${localWebOrigin}/`, 'web health')
  const verifiedProofs = []
  const unverifiedProofs = []
  for (const [url, label] of [
    [`${publicUrl}/`, 'tunnel root'],
    [`${publicUrl}${adminStudioProofPath}`, 'tunnel admin studio'],
  ]) {
    for (let attempt = 0; attempt <= 3; attempt += 1) {
      try {
        await waitForHttpOkFn(url, label, { passes: proofPasses })
        verifiedProofs.push(url)
        break
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        warnFn(`[CLOUDFLARE] ${label} check failed at ${url}: ${detail}${attempt < 3 ? '; retrying' : '; continuing without health confirmation'}`)
        if (attempt < 3) await sleepFn(10_000)
        else unverifiedProofs.push(url)
      }
    }
  }

  readyPublished = true
  console.info('[CLOUDFLARE] Ready', {
    publicUrl,
    backend: `${localBackendOrigin}/health`,
    web: `${localWebOrigin}/`,
    proofs: verifiedProofs,
    unverifiedProofs,
  })
}

export async function main() {
  await cleanupStaleProcesses()
  const publicUrl = await startRuntimeAfterTunnelReady()
  await publishReady(publicUrl)

  await new Promise(() => undefined)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[CLOUDFLARE] ${message}`)
    shutdown(1)
  })
}
