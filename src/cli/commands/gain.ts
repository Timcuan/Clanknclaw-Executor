import Table from 'cli-table3'
import { state } from '../../state.js'

export async function gainCli(
  opts: { history?: boolean },
  globalOpts: { json?: boolean },
): Promise<void> {
  const tokens = await state.listTokens()
  const total = tokens.reduce((sum, t) => sum + t.totalFeesClaimedETH, 0)
  const profitable = tokens.filter((t) => t.totalFeesClaimedETH > 0)

  if (globalOpts.json) {
    console.log(JSON.stringify({ totalEth: total, profitable: profitable.length, tokens }, null, 2))
    return
  }

  console.log(`\n💰 Total fees claimed: ${total.toFixed(6)} ETH`)
  console.log(`   Profitable tokens: ${profitable.length}/${tokens.length}`)

  if (opts.history && tokens.length > 0) {
    const table = new Table({
      head: ['Symbol', 'Fees Claimed (ETH)', 'Status', 'Source'],
    })
    const sorted = [...tokens].sort((a, b) => b.totalFeesClaimedETH - a.totalFeesClaimedETH)
    for (const t of sorted) {
      table.push([t.symbol, t.totalFeesClaimedETH.toFixed(6), t.status, t.sourceChain])
    }
    console.log(table.toString())
  }
}
