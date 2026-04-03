import type { TrendingToken } from '../../types.js'
import {
  fetchDexscreenerBoosts,
  fetchDexscreenerLatestProfiles,
  fetchGeckoTerminalTrending,
  fetchZoraBaseActivity,
} from '../../tools/screening.js'
import { fetchBankrBaseSignals, fetchSocialDeploySignals, peekBankrBaseSignals, peekSocialDeploySignals } from '../../tools/twitter.js'

export interface BaseSourceBatch {
  onchainSignals: TrendingToken[]
  xSignals: TrendingToken[]
  bankrSignals: TrendingToken[]
  zoraSignals: TrendingToken[]
}

export async function fetchBaseSourceBatch(options?: { consumeSocialSignals?: boolean }): Promise<BaseSourceBatch> {
  const [boosts, profiles, geckoPools, xSignals, bankrSignals, zoraSignals] = await Promise.all([
    fetchDexscreenerBoosts('base'),
    fetchDexscreenerLatestProfiles('base'),
    fetchGeckoTerminalTrending('base'),
    options?.consumeSocialSignals === false ? peekSocialDeploySignals() : fetchSocialDeploySignals(),
    options?.consumeSocialSignals === false ? peekBankrBaseSignals() : fetchBankrBaseSignals(),
    fetchZoraBaseActivity(),
  ])

  return {
    onchainSignals: [...geckoPools, ...boosts, ...profiles],
    xSignals,
    bankrSignals,
    zoraSignals,
  }
}
