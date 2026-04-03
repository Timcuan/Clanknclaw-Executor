import { createLogger } from './logger.js'
import { fetchDexscreenerTokenData, fetchGmgnTokenData } from './tools/screening.js'
import { fetchBaseSource, fetchBscSource, fetchSolanaMetadata } from './contract-extractor.js'
import { analyzeContractSource, createEmptyAnalysis } from './contract-analyzer.js'
import type { TrendingToken } from './types.js'

const log = createLogger('metadata-resolver')

/**
 * High-fidelity token metadata resolver.
 * Checks Solana, BSC, and Base in parallel if no chain is specified.
 */
export async function resolveTokenMetadata(
  address: string,
  chainHint?: string,
): Promise<TrendingToken | null> {
  const cleanAddress = address.trim()
  if (!cleanAddress) return null

  if (chainHint) {
    log.debug({ address: cleanAddress, chainHint }, 'Resolving metadata with chain hint')
    const dexToken = await fetchDexscreenerTokenData(chainHint, cleanAddress)
    if (dexToken) return dexToken
    return fetchGmgnTokenData(chainHint, cleanAddress)
  }

  // Automatic multi-chain lookup for CAs sent without context
  log.info({ address: cleanAddress }, 'Resolving metadata across all supported chains...')
  
  try {
    const results = await Promise.all([
      fetchDexscreenerTokenData('solana', cleanAddress),
      fetchDexscreenerTokenData('bsc', cleanAddress),
      fetchDexscreenerTokenData('base', cleanAddress),
    ])

    let found = results.find((r) => r !== null) ?? null

    // Fallback 1: direct GMGN (Faster indexing for New Launches)
    if (!found) {
      log.info({ address: cleanAddress }, 'Dexscreener miss — trying GMGN fallback...')
      const gmgnResults = await Promise.all([
        fetchGmgnTokenData('solana', cleanAddress),
        fetchGmgnTokenData('bsc', cleanAddress),
        fetchGmgnTokenData('base', cleanAddress),
      ])
      found = gmgnResults.find((r) => r !== null) ?? null
    }

    // Fallback 2: Pump.fun (Solana only)
    if (!found && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(cleanAddress)) {
      try {
        const pRes = await fetch(`https://frontend-api.pump.fun/coins/${cleanAddress}`, {
          signal: AbortSignal.timeout(5000),
        })
        if (pRes.ok) {
          const pData = (await pRes.json()) as {
            symbol: string
            name: string
            image_url: string
            description: string
            usd_market_cap: string | number
            website?: string
            twitter?: string
            telegram?: string
          }
          found = {
            chain: 'solana',
            address: cleanAddress,
            symbol: pData.symbol,
            name: pData.name,
            imageUrl: pData.image_url,
            description: pData.description,
            marketCap: Number(pData.usd_market_cap || 0),
            volume1h: 0,
            swaps1h: 0,
            holderCount: 0,
            priceChange1h: 0,
            source: 'pumpfun',
            socialLinks: {
              website: pData.website || undefined,
              twitter: pData.twitter || undefined,
              telegram: pData.telegram || undefined,
            },
          }
          log.info({ address: cleanAddress }, 'Resolved Solana metadata via Pump.fun fallback')
        }
      } catch (pErr) {
        log.warn({ err: pErr }, 'Pump.fun fallback failed')
      }
    }

    if (found) {
      log.info({ address: cleanAddress, chain: found.chain }, 'Token metadata resolved, starting contract analysis...')
      
      // Bongkar Backend: Extract and Analyze
      try {
        let analysis = createEmptyAnalysis()
        if (found.chain === 'base') {
          const source = await fetchBaseSource(cleanAddress)
          if (source) {
            analysis = analyzeContractSource(source.sourceCode, source.contractName)
            analysis.sourceCode = source.sourceCode
          }
        } else if (found.chain === 'bsc') {
          const source = await fetchBscSource(cleanAddress)
          if (source) {
            analysis = analyzeContractSource(source.sourceCode, source.contractName)
            analysis.sourceCode = source.sourceCode
          }
        } else if (found.chain === 'solana') {
          const solMetadata = await fetchSolanaMetadata(cleanAddress)
          if (solMetadata) {
            analysis = { ...createEmptyAnalysis(true), features: ['Solana Program Data Detected'] }
          }
        }
        found.analysis = analysis
      } catch (analysisErr) {
        log.error({ err: analysisErr }, 'Contract analysis failed — proceeding with metadata only')
      }

      log.info({ address: cleanAddress, chain: found.chain }, 'Token metadata and analysis resolved')
    } else {
      log.warn({ address: cleanAddress }, 'No metadata found on any supported chain')
    }
    
    return found
  } catch (err) {
    log.error({ err, address: cleanAddress }, 'Multi-chain metadata resolution failed')
    return null
  }
}
