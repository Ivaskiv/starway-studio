import express from 'express'
import mentorRoutes from '../../../src/modules/ai-mentor/routes.js'
import { prisma } from '../../../src/db/client.js'

const url = new URL(process.env.DATABASE_URL ?? '')
if (process.env.NODE_ENV !== 'test' || process.env.STARWAY_ISOLATED_DB_TEST !== '1' || url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/starway_payment_test' || process.env.DIRECT_URL !== process.env.DATABASE_URL) throw new Error('Unsafe test target')
const rows = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`
if (rows[0]?.name !== 'starway_payment_test') throw new Error('Unsafe database')
const app = express()
app.use(express.json())
app.use('/api/mentor', mentorRoutes)
const server = app.listen(0, '127.0.0.1', () => {
  const address = server.address()
  if (address && typeof address !== 'string') console.log(`TEST_SERVER_READY:${address.port}`)
})
process.on('SIGTERM', () => server.close(() => { void prisma.$disconnect().finally(() => process.exit(0)) }))
