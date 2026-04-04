import { describe, it, expect } from 'vitest'
import { buildDashboardApp } from './server.js'

describe('dashboard auth', () => {
  it('redirects to /login for unauthenticated requests', async () => {
    const app = buildDashboardApp({ password: 'secret' })
    const res = await app.fetch(new Request('http://localhost/'))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toContain('/login')
  })

  it('returns 200 for /login page without auth', async () => {
    const app = buildDashboardApp({ password: 'secret' })
    const res = await app.fetch(new Request('http://localhost/login'))
    expect(res.status).toBe(200)
  })

  it('rejects wrong password', async () => {
    const app = buildDashboardApp({ password: 'secret' })
    const res = await app.fetch(new Request('http://localhost/login', {
      method: 'POST',
      body: new URLSearchParams({ password: 'wrong' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }))
    expect(res.status).toBe(401)
  })

  it('accepts correct password and sets session cookie', async () => {
    const app = buildDashboardApp({ password: 'secret' })
    const res = await app.fetch(new Request('http://localhost/login', {
      method: 'POST',
      body: new URLSearchParams({ password: 'secret' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }))
    expect(res.status).toBe(302)
    const cookie = res.headers.get('set-cookie')
    expect(cookie).toContain('session=')
    expect(cookie).toContain('HttpOnly')
  })

  it('rate limits after 5 failed attempts', async () => {
    const app = buildDashboardApp({ password: 'secret' })
    for (let i = 0; i < 5; i++) {
      await app.fetch(new Request('http://localhost/login', {
        method: 'POST',
        body: new URLSearchParams({ password: 'wrong' }),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '1.2.3.4' },
      }))
    }
    const res = await app.fetch(new Request('http://localhost/login', {
      method: 'POST',
      body: new URLSearchParams({ password: 'secret' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '1.2.3.4' },
    }))
    expect(res.status).toBe(429)
  })
})
