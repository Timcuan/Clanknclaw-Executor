// src/cli/format.test.ts
import { describe, it, expect } from 'vitest'
import { formatEth, formatStatus, tokenRow, truncateAddress } from './format.js'

describe('CLI formatters', () => {
  it('formatEth shows 6 decimal places', () => {
    expect(formatEth('0.123456789')).toBe('0.123457')
  })

  it('formatStatus returns colored string for each status', () => {
    expect(formatStatus('active')).toContain('active')
    expect(formatStatus('dead')).toContain('dead')
    expect(formatStatus('pending')).toContain('pending')
  })

  it('truncateAddress shortens address', () => {
    expect(truncateAddress('0x1234567890123456789012345678901234567890')).toBe(
      '0x1234...7890',
    )
  })

  it('tokenRow returns array of formatted values', () => {
    const token = {
      symbol: 'TEST',
      address: '0x1234567890123456789012345678901234567890' as `0x${string}`,
      status: 'active' as const,
      volume24h: 1234.56,
      totalFeesClaimedETH: 0.001234,
      deployedAt: Date.now(),
    }
    const row = tokenRow(token)
    expect(row).toHaveLength(6)
    expect(row[0]).toBe('TEST')
  })
})
