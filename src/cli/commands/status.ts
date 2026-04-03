import Table from 'cli-table3'
import { loadPersistedAgentControlStatus } from '../../agent-control.js'
import { state } from '../../state.js'
import { getSignerWallet, getWalletBalanceSummary } from '../../wallet.js'

export async function statusCli(opts: { json?: boolean }): Promise<void> {
  const [active, dead, pending, balance] = await Promise.all([
    state.listTokens('active'),
    state.listTokens('dead'),
    state.listTokens('pending'),
    getWalletBalanceSummary(getSignerWallet()),
  ])
  const control = await loadPersistedAgentControlStatus()

  const data = {
    signerWallet: balance.address,
    balance:
      balance.balanceUSD === null
        ? `${balance.balanceETH} ETH`
        : `${balance.balanceETH} ETH ($${balance.balanceUSD.toLocaleString()})`,
    activeTokens: active.length,
    deadTokens: dead.length,
    pendingTokens: pending.length,
    totalDeployed: active.length + dead.length + pending.length,
    screener: control.agents.screener.enabled
      ? `running (${Math.round(control.agents.screener.intervalMs / 60_000)}m)`
      : `paused (${Math.round(control.agents.screener.intervalMs / 60_000)}m)`,
    manager: control.agents.manager.enabled
      ? `running (${Math.round(control.agents.manager.intervalMs / 60_000)}m)`
      : `paused (${Math.round(control.agents.manager.intervalMs / 60_000)}m)`,
  }

  if (opts.json) {
    console.log(JSON.stringify(data, null, 2))
    return
  }

  const table = new Table({ head: ['Key', 'Value'] })
  for (const [k, v] of Object.entries(data)) {
    table.push([k, String(v)])
  }
  console.log(table.toString())
}
