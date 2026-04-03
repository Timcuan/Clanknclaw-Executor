import { describe, it, expect } from 'vitest'
import { assertRewardSafety } from './executor.js'
import type { RewardRecipient } from './deployer.js'

describe('assertRewardSafety', () => {
  const ourWallet = '0x9999999999999999999999999999999999999999'

  it('throws when any recipient admin is not OUR_WALLET', () => {
    const recipients: RewardRecipient[] = [
      { admin: '0xwrong0000000000000000000000000000000000' as `0x${string}`, recipient: ourWallet as `0x${string}`, bps: 9990, token: 'Both' },
      { admin: ourWallet as `0x${string}`, recipient: '0xtracked000000000000000000000000000000001' as `0x${string}`, bps: 10, token: 'Both' },
    ]
    expect(() => assertRewardSafety({ recipients }, ourWallet)).toThrow(/REWARD BUG.*admin/)
  })

  it('throws when recipients array is empty', () => {
    expect(() => assertRewardSafety({ recipients: [] }, ourWallet)).toThrow(/REWARD BUG.*empty/)
  })

  it('throws when OUR_WALLET is missing from recipients', () => {
    const recipients: RewardRecipient[] = [
      { admin: ourWallet as `0x${string}`, recipient: '0x1111111111111111111111111111111111111111' as `0x${string}`, bps: 10000, token: 'Both' },
    ]
    expect(() => assertRewardSafety({ recipients }, ourWallet)).toThrow(/REWARD BUG.*recipient/i)
  })

  it('passes when feeRecipient is a custom address (not OUR_WALLET)', () => {
    // feeRecipient can be any address — admin must still be OUR_WALLET
    const recipients: RewardRecipient[] = [
      { admin: ourWallet as `0x${string}`, recipient: ourWallet as `0x${string}`, bps: 1, token: 'Both' },
      { admin: ourWallet as `0x${string}`, recipient: '0x1111111111111111111111111111111111111111' as `0x${string}`, bps: 9999, token: 'Both' },
    ]
    expect(() => assertRewardSafety({ recipients }, ourWallet)).not.toThrow()
  })

  it('passes with correct reward config', () => {
    const recipients: RewardRecipient[] = [
      { admin: ourWallet as `0x${string}`, recipient: ourWallet as `0x${string}`, bps: 10000, token: 'Both' },
    ]
    expect(() => assertRewardSafety({ recipients }, ourWallet)).not.toThrow()
  })
})
