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
 * Analyzes a Solidity source code string (or null for unverified contracts).
 * Strips comments before running regex checks to avoid false positives.
 */
export function analyzeContract(sourceCode: string | null): ContractAnalysis {
  const isVerified = typeof sourceCode === 'string' && sourceCode.trim().length > 0

  if (!isVerified) {
    return {
      isVerified: false,
      hasMint: false,
      hasTax: false,
      hasBlacklist: false,
      isRenounced: false,
      features: [],
    }
  }

  // Strip comments before regex checks to avoid false positives
  const stripped = sourceCode
    .replace(/\/\/[^\n]*/g, '')       // remove // comments
    .replace(/\/\*[\s\S]*?\*\//g, '') // remove /* */ comments

  const hasMint = /\bfunction\s+mint\s*\(/.test(stripped)
  const hasTax = /\b(transferTax|sellTax|buyTax|_tax)\b/.test(stripped)
  const hasBlacklist = /\b(blacklist|blocklist)\s*\[/.test(stripped)
  const isRenounced = /renounceownership/i.test(stripped)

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
    features,
  }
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
