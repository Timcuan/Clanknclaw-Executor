import { randomBytes, timingSafeEqual } from 'node:crypto'

const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const MAX_ATTEMPTS = 5
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000 // 15 minutes

interface SessionEntry {
  createdAt: number
}

export class SessionStore {
  private sessions = new Map<string, SessionEntry>()
  private ttlMs: number

  constructor(ttlMs = DEFAULT_SESSION_TTL_MS) {
    this.ttlMs = ttlMs
  }

  create(): string {
    const token = randomBytes(32).toString('hex')
    this.sessions.set(token, { createdAt: Date.now() })
    return token
  }

  validate(token: string): boolean {
    const entry = this.sessions.get(token)
    if (!entry) return false
    if (Date.now() - entry.createdAt > this.ttlMs) {
      this.sessions.delete(token)
      return false
    }
    return true
  }

  invalidate(token: string): void {
    this.sessions.delete(token)
  }

  invalidateAll(): void {
    this.sessions.clear()
  }
}

interface AttemptRecord {
  count: number
  firstAttemptAt: number
}

export class LoginRateLimiter {
  private attempts = new Map<string, AttemptRecord>()

  isBlocked(ip: string): boolean {
    const record = this.attempts.get(ip)
    if (!record) return false
    if (Date.now() - record.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      this.attempts.delete(ip)
      return false
    }
    return record.count >= MAX_ATTEMPTS
  }

  recordFailure(ip: string): void {
    const record = this.attempts.get(ip)
    if (!record || Date.now() - record.firstAttemptAt > LOCKOUT_WINDOW_MS) {
      this.attempts.set(ip, { count: 1, firstAttemptAt: Date.now() })
    } else {
      record.count++
    }
  }

  recordSuccess(ip: string): void {
    this.attempts.delete(ip)
  }
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('hex')
}

export function validateCsrfToken(provided: string, expected: string): boolean {
  if (provided.length !== expected.length) return false
  try {
    return timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  } catch {
    return false
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {}
  return Object.fromEntries(
    cookieHeader.split(';').map((c) => {
      const [k, ...v] = c.trim().split('=')
      return [k?.trim() ?? '', v.join('=').trim()]
    }),
  )
}

export function buildSetCookieHeader(name: string, value: string, maxAgeSeconds: number): string {
  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`
}
