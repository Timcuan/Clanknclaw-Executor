import { describe, test, expect } from 'vitest'
import { analyzeContract } from './contract-analyzer.js'

describe('analyzeContract', () => {
  test('isVerified is false when sourceCode is null', () => {
    const result = analyzeContract(null)
    expect(result.isVerified).toBe(false)
  })

  test('isVerified is true when sourceCode is non-empty', () => {
    const result = analyzeContract('pragma solidity ^0.8.0; contract T {}')
    expect(result.isVerified).toBe(true)
  })

  test('hasMint is false for comment-only mint mention', () => {
    const source = `
      // TODO: consider adding mint feature later
      contract Token {}
    `
    const result = analyzeContract(source)
    expect(result.hasMint).toBe(false)
  })

  test('hasMint is true when mint function exists', () => {
    const source = `
      contract Token {
        function mint(address to, uint256 amount) external onlyOwner {}
      }
    `
    const result = analyzeContract(source)
    expect(result.hasMint).toBe(true)
  })

  test('hasTax is false for comment mention', () => {
    const source = `// no tax mechanism\ncontract Token {}`
    const result = analyzeContract(source)
    expect(result.hasTax).toBe(false)
  })
})
