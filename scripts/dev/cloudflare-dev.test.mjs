import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildCloudflareDevChildEnv,
  classifyCloudflareProcessExit,
  startRuntimeAfterTunnelReady,
} from './cloudflare-dev.mjs'

test('cloudflared exit after readiness shuts down the local runtime', () => {
  assert.equal(
    classifyCloudflareProcessExit({ stopping: false, readyPublished: true }),
    'shutdown',
  )
})

test('starts the backend runtime only after the new tunnel URL is written', async () => {
  const publicUrl = 'https://new-tunnel.trycloudflare.com'
  const calls = []

  await startRuntimeAfterTunnelReady({
    startTunnelFn: () => calls.push('tunnel'),
    waitForTunnelUrlFn: async () => {
      calls.push(`url:${publicUrl}`)
      return publicUrl
    },
    updateLocalEnvFn: async (url) => calls.push(`env:${url}`),
    startDevFn: (url) => calls.push(`runtime:${url}`),
  })

  assert.deepEqual(calls, [
    'tunnel',
    `url:${publicUrl}`,
    `env:${publicUrl}`,
    `runtime:${publicUrl}`,
  ])

  const childEnv = buildCloudflareDevChildEnv(publicUrl, {})
  assert.equal(childEnv.TELEGRAM_PUBLIC_FRONTEND_URL, publicUrl)
})

test('redirects are healthy and a failed tunnel probe does not stop startup', async () => {
  const { waitForHttpOk, publishReady } = await import('./cloudflare-dev.mjs')
  for (const status of [300, 302, 304, 399]) {
    await waitForHttpOk('https://example.test/', 'redirect', {
      fetchFn: async (_url, options) => {
        assert.equal(options.redirect, 'manual')
        return { ok: false, status }
      },
    })
  }
  const warnings = [], pauses = [], calls = []
  await publishReady('https://example.test', {
    waitForHttpOkFn: async (url) => {
      calls.push(url)
      if (url === 'https://example.test/') throw new Error('HTTP 503')
    },
    sleepFn: async ms => pauses.push(ms),
    warnFn: (...args) => warnings.push(args.join(' ')),
  })
  assert.equal(calls.filter(url => url === 'https://example.test/').length, 4)
  assert.deepEqual(pauses, [10_000, 10_000, 10_000])
  assert.ok(warnings.some(warning => warning.includes('https://example.test/') && warning.includes('503')))
})
