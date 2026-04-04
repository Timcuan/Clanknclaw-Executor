import { describe, it, expect } from 'vitest'
import { SessionStore, LoginRateLimiter, generateCsrfToken, validateCsrfToken } from './auth.js'

describe('SessionStore', () => {
  it('creates a session and retrieves it', () => {
    const store = new SessionStore()
    const token = store.create()
    expect(store.validate(token)).toBe(true)
  })

  it('invalidates a session', () => {
    const store = new SessionStore()
    const token = store.create()
    store.invalidate(token)
    expect(store.validate(token)).toBe(false)
  })

  it('rejects unknown tokens', () => {
    const store = new SessionStore()
    expect(store.validate('fake-token')).toBe(false)
  })

  it('expires sessions after TTL', async () => {
    const store = new SessionStore(50) // 50ms TTL
    const token = store.create()
    await new Promise((r) => setTimeout(r, 60))
    expect(store.validate(token)).toBe(false)
  })
})

describe('LoginRateLimiter', () => {
  it('allows up to 5 attempts', () => {
    const limiter = new LoginRateLimiter()
    for (let i = 0; i < 5; i++) {
      expect(limiter.isBlocked('127.0.0.1')).toBe(false)
      limiter.recordFailure('127.0.0.1')
    }
    expect(limiter.isBlocked('127.0.0.1')).toBe(true)
  })

  it('does not block different IPs', () => {
    const limiter = new LoginRateLimiter()
    for (let i = 0; i < 5; i++) limiter.recordFailure('10.0.0.1')
    expect(limiter.isBlocked('10.0.0.2')).toBe(false)
  })

  it('clears on successful login', () => {
    const limiter = new LoginRateLimiter()
    for (let i = 0; i < 4; i++) limiter.recordFailure('127.0.0.1')
    limiter.recordSuccess('127.0.0.1')
    expect(limiter.isBlocked('127.0.0.1')).toBe(false)
  })
})

describe('CSRF tokens', () => {
  it('generates and validates a token', () => {
    const token = generateCsrfToken()
    expect(token).toHaveLength(64) // 32 bytes hex
    expect(validateCsrfToken(token, token)).toBe(true)
  })

  it('rejects mismatched tokens', () => {
    expect(validateCsrfToken('aaa', 'bbb')).toBe(false)
  })
})
