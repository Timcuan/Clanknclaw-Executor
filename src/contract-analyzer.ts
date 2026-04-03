export interface ContractAnalysis {
  isVerified: boolean
  hasMint: boolean
  hasTax: boolean
  hasBlacklist: boolean
  isRenounced: boolean
  detectedName?: string | undefined
  features: string[]
  sourceCode?: string | undefined
}

/**
 * Analyzes Solidity source code for key features.
 */
export function analyzeContractSource(source: string, originalName?: string): ContractAnalysis {
  const normalized = source.toLowerCase()
  
  const hasMint = /function\s+mint|(_mint\s*\()/i.test(normalized) && !/contract\s+.*is.*ERC20Mintable/i.test(normalized) // Simple check
  const hasTax = /fee|tax|marketing|liquidity/i.test(normalized)
  const hasBlacklist = /blacklist|isbot|restricted|frozen/i.test(normalized)
  const isRenounced = /renounceownership/i.test(normalized)

  const features: string[] = []
  if (hasMint) features.push('Mintable')
  if (hasTax) features.push('Tax/Fee Logic')
  if (hasBlacklist) features.push('Blacklist/Anti-Bot')
  if (isRenounced) features.push('Ownership Renounceable')

  return {
    isVerified: true,
    hasMint,
    hasTax,
    hasBlacklist,
    isRenounced,
    detectedName: originalName ?? undefined,
    features,
  }
}

/**
 * Fallback analyzer for unverified or non-Solidity contracts.
 */
export function createEmptyAnalysis(isVerified = false): ContractAnalysis {
  return {
    isVerified,
    hasMint: false,
    hasTax: false,
    hasBlacklist: false,
    isRenounced: false,
    features: [],
  }
}
