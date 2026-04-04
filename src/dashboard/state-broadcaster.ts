import { loadPersistedAgentControlStatus } from '../agent-control.js'
import { state } from '../state.js'
import { getSignerWallet, getWalletBalanceSummary } from '../wallet.js'
import { loadRuntimeHealthSnapshot } from '../runtime-health.js'
import { hub, type WsMessage } from './ws-hub.js'

const BROADCAST_INTERVAL_MS = 10_000 // 10 seconds

let interval: ReturnType<typeof setInterval> | null = null

export async function aggregateAppState(): Promise<WsMessage> {
  const { buildBaseFlowPayload } = await import('../tools/candidate-board.js')
  const [active, dead, pending, balance, control, health, baseFlow] = await Promise.all([
    state.listTokens('active'),
    state.listTokens('dead'),
    state.listTokens('pending'),
    getWalletBalanceSummary(getSignerWallet()),
    loadPersistedAgentControlStatus(),
    loadRuntimeHealthSnapshot(),
    buildBaseFlowPayload(12) // Fetch most recent whale flow
  ])

  const totalEthEarned = [...active, ...dead].reduce((acc, t) => acc + (t.totalFeesClaimedETH ?? 0), 0)
  const pendingEth = 0 // Placeholder: would require real-time factory query, leaving for manager to update state.json
  
  const deadDeploys = dead.length

  return {
    type: 'state_update',
    payload: {
      updatedAt: Date.now(),
      wallet: {
        address: balance?.address ?? 'unknown',
        eth: balance?.balanceETH ?? 0,
        usd: balance?.balanceUSD ?? 0,
      },
      rewards: {
        totalEthEarned,
        pendingEth,
        activeDeploys: active.length,
        deadDeploys,
      },
      agents: {
        screener: control.agents.screener,
        manager: control.agents.manager,
      },
      tokens: {
        activeCount: active.length,
        deadCount: dead.length,
        pendingCount: pending.length,
      },
      health: {
        telegram: health.telegram.status,
        relay: health.relay.status,
      },
      flow: baseFlow,
    }
  }
}

export function startStateBroadcaster(): void {
  if (interval) return
  
  interval = setInterval(async () => {
    try {
      const state = await aggregateAppState()
      hub.broadcast(state)
    } catch (err) {
      console.error('Failed to broadcast app state:', err)
    }
  }, BROADCAST_INTERVAL_MS)
}

export function stopStateBroadcaster(): void {
  if (interval) {
    clearInterval(interval)
    interval = null
  }
}

export function broadcastAppEvent(type: string, payload: Record<string, unknown>): void {
  hub.broadcast({
    type: 'app_event',
    event: type,
    payload,
    timestamp: Date.now(),
  })
}
