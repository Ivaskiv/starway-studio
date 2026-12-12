import { describe, expect, it } from 'vitest'
import { requireVerifiedDatabaseTls } from '../src/database-tls.js'

describe('isolated PostgreSQL TLS exception', () => {
  const isolated = 'postgresql://test:test@127.0.0.1:55432/starway_payment_test?sslmode=disable'
  const enabled = { NODE_ENV: 'test', STARWAY_ISOLATED_DB_TEST: '1' }
  it('allows only the explicit isolated loopback target', () => {
    expect(new URL(requireVerifiedDatabaseTls(isolated, enabled)!).searchParams.get('sslmode')).toBe('disable')
  })
  it.each([
    ['postgresql://test:test@remote.test:55432/starway_payment_test?sslmode=disable', enabled],
    ['postgresql://test:test@127.0.0.1:5432/starway_payment_test?sslmode=disable', enabled],
    ['postgresql://test:test@127.0.0.1:55432/other?sslmode=disable', enabled],
    [isolated, { NODE_ENV: 'test' }],
    [isolated, { NODE_ENV: 'production', STARWAY_ISOLATED_DB_TEST: '1' }],
  ])('rejects insecure non-authorized target %s', (url, env) => {
    expect(() => requireVerifiedDatabaseTls(url, env)).toThrow('insecure TLS mode')
  })
  it('preserves required TLS on production remote connections', () => {
    const result = requireVerifiedDatabaseTls('postgresql://test:test@remote.test/db', { NODE_ENV: 'production', STARWAY_ISOLATED_DB_TEST: '1' })!
    expect(new URL(result).searchParams.get('sslmode')).toBe('require')
  })
})
