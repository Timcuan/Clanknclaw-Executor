import ora from 'ora'
import { state } from '../../state.js'
import { claimTokenRewards } from '../../tools/deployer.js'

export async function claimCli(opts: {
  all?: boolean
  token?: string
  dryRun?: boolean
}): Promise<void> {
  const tokens = opts.token
    ? [await state.getToken(opts.token as `0x${string}`)].filter(Boolean)
    : await state.listTokens('active')

  if (tokens.length === 0) {
    console.log('No active tokens to claim from.')
    return
  }

  for (const token of tokens) {
    if (!token) continue
    const spinner = ora(`Claiming from $${token.symbol}...`).start()

    if (opts.dryRun) {
      spinner.info(`[dry-run] Would claim from ${token.symbol} (${token.address})`)
      continue
    }

    try {
      const txHash = await claimTokenRewards(token.address)
      if (txHash) {
        spinner.succeed(`Claimed from $${token.symbol} — tx: ${txHash}`)
      } else {
        spinner.warn(`No fees available for $${token.symbol}`)
      }
    } catch (err) {
      spinner.fail(`Claim failed for $${token.symbol}: ${String(err)}`)
    }
  }
}
