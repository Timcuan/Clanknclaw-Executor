import { describe, it, expect, vi } from 'vitest'

describe('GET /api/config', () => {
  it('returns current config as JSON', async () => {
    vi.mock('../../config.js', () => ({
      getConfig: vi.fn().mockResolvedValue({ deployment: { fees: { type: 'static' } }, operations: {}, llm: {} }),
    }))
    const { handleGetConfig } = await import('./config.js')
    const res = await handleGetConfig()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveProperty('deployment')
  })
})

describe('PATCH /api/config', () => {
  it('rejects invalid fee percent', async () => {
    const { handlePatchConfig } = await import('./config.js')
    const req = new Request('http://localhost/api/config', {
      method: 'PATCH',
      body: JSON.stringify({ deployment: { fees: { clankerFeePercent: 999 } } }),
      headers: { 'Content-Type': 'application/json' },
    })
    const res = await handlePatchConfig(req)
    expect(res.status).toBe(400)
  })
})
