import type { TrendingToken } from '../../types.js'
import {
  fetchGmgnTrending,
  fetchZoraBaseActivity,
} from '../../tools/screening.js'
import { fetchBankrBaseSignals, fetchSocialDeploySignals, peekBankrBaseSignals, peekSocialDeploySignals } from '../../tools/nitter.js'

export interface BaseSourceBatch {
  onchainSignals: TrendingToken[]
  xSignals: TrendingToken[]
  bankrSignals: TrendingToken[]
  zoraSignals: TrendingToken[]
}

export async function fetchBaseSourceBatch(options?: { consumeSocialSignals?: boolean }): Promise<BaseSourceBatch> {
  const [gmgnBase, xSignals, bankrSignals, zoraSignals] = await Promise.all([
    fetchGmgnTrending('base', '1h'),
    options?.consumeSocialSignals === false ? peekSocialDeploySignals() : fetchSocialDeploySignals(),
    options?.consumeSocialSignals === false ? peekBankrBaseSignals() : fetchBankrBaseSignals(),
    fetchZoraBaseActivity(),
  ])

  return {
    onchainSignals: gmgnBase,
    xSignals,
    bankrSignals,
    zoraSignals,
  }
}
