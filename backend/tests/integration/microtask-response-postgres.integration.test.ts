import { randomUUID } from 'node:crypto'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PrismaClient } from '@starway/db/prisma-client'

const enabled = process.env.RUN_MICROTASK_RESPONSE_INTEGRATION === '1'
describe.skipIf(!enabled)('MicroTaskResponse authenticated PostgreSQL contract', () => {
  const ownerId = randomUUID(), otherId = randomUUID(), taskId = randomUUID(), secondTaskId = randomUUID()
  let db: PrismaClient, child: ChildProcessWithoutNullStreams | undefined, base: string, ownerToken: string, otherToken: string, responseId: string
  async function stopServer() {
    if (!child || child.exitCode !== null) return
    const proc = child
    await new Promise<void>(resolve => { proc.once('exit', () => resolve()); proc.kill('SIGTERM') })
    child = undefined
  }
  async function startServer() {
    child = spawn('pnpm', ['exec', 'tsx', '--tsconfig', 'backend/tsconfig.json', 'backend/tests/integration/fixtures/microtask-response-server.ts'], { cwd: process.cwd(), env: process.env, stdio: 'pipe' })
    const proc = child
    base = await new Promise<string>((resolve, reject) => {
      let output = ''
      const timer = setTimeout(() => reject(new Error(`server startup timed out: ${output.slice(-1500)}`)), 25000)
      proc.stdout.on('data', chunk => { output += String(chunk); const match = output.match(/TEST_SERVER_READY:(\d+)/); if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`) } })
      proc.stderr.on('data', chunk => { output += String(chunk) })
      proc.once('exit', code => { clearTimeout(timer); reject(new Error(`server exited ${code}: ${output.slice(-1500)}`)) })
    })
  }
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? '')
    if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL || process.env.STARWAY_ISOLATED_DB_TEST !== '1') throw Error('Unsafe database target')
    db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } })
    const rows = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
    if (rows[0]?.name !== 'starway_payment_test') throw Error('Unsafe database')
    for (const id of [ownerId, otherId]) {
      await db.user.create({ data: { id, email: `${id}@example.invalid`, telegramChatId: `test-${id}` } })
      await db.subscription.create({ data: { userId: id, status: 'ACTIVE', planCode: 'test', currentPeriodEnd: new Date('2099-01-01') } })
    }
    await db.microTask.create({ data: { id: taskId, userId: ownerId, title: 'Test task' } })
    await db.microTask.create({ data: { id: secondTaskId, userId: ownerId, title: 'Second test task' } })
    const { generateAccessToken } = await import('@/modules/auth/service/tokens.js')
    const token = (id: string) => generateAccessToken({ id, role: 'USER', activeRole: 'USER', email: null })
    ownerToken = token(ownerId); otherToken = token(otherId)
    await startServer()
  }, 60000)
  afterAll(async () => {
    await stopServer()
    if (db) {
      await db.microTask.deleteMany({ where: { id: { in: [taskId, secondTaskId] }, userId: ownerId } })
      await db.subscription.deleteMany({ where: { userId: { in: [ownerId, otherId] } } })
      await db.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } })
      await db.$disconnect()
    }
  }, 30000)
  const request = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}/api/mentor${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  it('authenticates, isolates ownership, upserts once, and defaults consent to false', async () => {
    expect((await request('POST', '/micro-tasks/response', undefined, { microTaskId: taskId, reflection: 'x' })).status).toBe(401)
    expect((await request('POST', '/micro-tasks/response', otherToken, { microTaskId: taskId, reflection: 'x' })).status).toBe(404)
    const first = await request('POST', '/micro-tasks/response', ownerToken, { microTaskId: taskId, userId: otherId, reflection: 'draft' })
    expect(first.status).toBe(200)
    const saved = await first.json() as { id: string; userId: string; allowAnalysis: boolean; completed: boolean }
    responseId = saved.id
    expect(saved).toMatchObject({ userId: ownerId, allowAnalysis: false, completed: false })
    const again = await request('POST', '/micro-tasks/response', ownerToken, { microTaskId: taskId, reflection: 'finished', completed: true })
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ id: responseId, reflection: 'finished', completed: true, allowAnalysis: false })
    expect(await db.microTaskResponse.count({ where: { microTaskId: taskId } })).toBe(1)
    expect((await request('POST', `/micro-tasks/response/${responseId}/complete`, otherToken, {})).status).toBe(404)
    const otherRead = await request('GET', '/micro-tasks/response', otherToken)
    expect(otherRead.status).toBe(200)
    expect(await otherRead.json()).toEqual([])
  }, 30000)
  it('persists after the backend process is restarted', async () => {
    await stopServer()
    await startServer()
    const read = await request('GET', '/micro-tasks/response', ownerToken)
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual([expect.objectContaining({ id: responseId, microTaskId: taskId, userId: ownerId, reflection: 'finished', allowAnalysis: false, completed: true })])
  }, 40000)
  it('enforces owner foreign key and denies Data API roles', async () => {
    await expect(db.microTaskResponse.create({ data: { microTaskId: taskId, userId: ownerId } })).rejects.toMatchObject({ code: 'P2002' })
    await expect(db.microTaskResponse.create({ data: { microTaskId: secondTaskId, userId: otherId } })).rejects.toMatchObject({ code: 'P2003' })
    for (const role of ['anon', 'authenticated']) {
      await expect(db.$transaction(async tx => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`)
        await tx.$queryRaw`SELECT * FROM "MicroTaskResponse"`
      })).rejects.toThrow()
    }
    const rows = await db.$queryRaw<Array<{ rls: boolean; anon_select: boolean; auth_select: boolean }>>`SELECT c.relrowsecurity AS rls, has_table_privilege('anon', c.oid, 'SELECT') AS anon_select, has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_select FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='MicroTaskResponse'`
    expect(rows).toEqual([{ rls: true, anon_select: false, auth_select: false }])
  })
})
