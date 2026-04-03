import { createLogger } from './logger.js'

const log = createLogger('contract-extractor')

const BASESCAN_API = 'https://api.basescan.org/api'
const BSCSCAN_API = 'https://api.bscscan.com/api'

export interface ContractSource {
  sourceCode: string
  contractName: string
  compilerVersion?: string
  optimizationUsed?: boolean
  runs?: number
}

/**
 * Fetches verified Solidity source from Explorer APIs.
 */
async function fetchEthSource(
  apiUrl: string,
  address: string,
  apiKey?: string,
): Promise<ContractSource | null> {
  const url = `${apiUrl}?module=contract&action=getsourcecode&address=${address}${apiKey ? `&apikey=${apiKey}` : ''}`
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const data = await res.json()
    if (data.status !== '1' || !data.result || !data.result[0]) return null
    
    const result = data.result[0]
    if (!result.SourceCode) return null // Not verified

    return {
      sourceCode: result.SourceCode,
      contractName: result.ContractName,
      compilerVersion: result.CompilerVersion,
      optimizationUsed: result.OptimizationUsed === '1',
      runs: Number(result.Runs || 0),
    }
  } catch (err) {
    log.error({ err, address }, 'Failed to fetch ETH source code')
    return null
  }
}

export async function fetchBaseSource(address: string): Promise<ContractSource | null> {
  return fetchEthSource(BASESCAN_API, address, process.env['BASESCAN_API_KEY'])
}

export async function fetchBscSource(address: string): Promise<ContractSource | null> {
  return fetchEthSource(BSCSCAN_API, address, process.env['BSCSCAN_API_KEY'])
}

/**
 * For Solana, we check for Anchor IDL or Program Metadata.
 * This is a placeholder for Solana-specific 'bongkar' logic.
 */
export async function fetchSolanaMetadata(_address: string): Promise<Record<string, unknown> | null> {
  // In a real implementation, we would query Solscan IDL or use @coral-xyz/anchor's Program.fetchIdl
  return null
}
