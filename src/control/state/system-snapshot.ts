import { getAgentControlAction, getDeployPreferencesAction, getWalletConfigAction } from '../actions/admin.js'
import { operatorDecisions } from '../../operator-decisions.js'
import { isRelayEnabled } from '../../relay-client.js'
import { loadRuntimeHealthSnapshot } from '../../runtime-health.js'
import { getSourceHealth } from '../../source-health.js'
import { buildEventFeed, type ControlPlaneEvent } from './event-feed.js'
import { buildDiscoverySnapshot, type DiscoverySnapshot } from './discovery-snapshot.js'

export interface SystemSnapshot {
  generatedAt: number
  relay: {
    enabled: boolean
    runtime: Awaited<ReturnType<typeof loadRuntimeHealthSnapshot>>['relay']
  }
  telegram: Awaited<ReturnType<typeof loadRuntimeHealthSnapshot>>['telegram']
  sources: ReturnType<typeof getSourceHealth>
  agentControl: ReturnType<typeof getAgentControlAction>
  wallet: Awaited<ReturnType<typeof getWalletConfigAction>>
  deployPreferences: Awaited<ReturnType<typeof getDeployPreferencesAction>>
  eventFeed: ControlPlaneEvent[]
  discovery: DiscoverySnapshot
  recentDecisions: Awaited<ReturnType<typeof operatorDecisions.getRecent>>
}

export async function buildSystemSnapshot(): Promise<SystemSnapshot> {
  const [runtimeHealth, wallet, deployPreferences, eventFeed, discovery, recentDecisions] = await Promise.all([
    loadRuntimeHealthSnapshot(),
    getWalletConfigAction(),
    getDeployPreferencesAction(),
    buildEventFeed(),
    buildDiscoverySnapshot(),
    operatorDecisions.getRecent(5),
  ])

  return {
    generatedAt: Date.now(),
    relay: {
      enabled: isRelayEnabled(),
      runtime: runtimeHealth.relay,
    },
    telegram: runtimeHealth.telegram,
    sources: getSourceHealth(),
    agentControl: getAgentControlAction(),
    wallet,
    deployPreferences,
    eventFeed,
    discovery,
    recentDecisions,
  }
}
