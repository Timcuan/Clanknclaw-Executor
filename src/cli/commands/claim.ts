import ora from 'ora'
import { state } from '../../state.js'
import { claimTokenRewards } from '../../tools/deployer.js'

const MAX_CONCURRENT_CLAIMS = 3

async function claimOne(token: { address: `0x${string}`; symbol: string }, dryRun: boolean): Promise<void> {
  const spinner = ora(`Claiming from $${token.symbol}...`).start()

  if (dryRun) {
    spinner.info(`[dry-run] Would claim from ${token.symbol} (${token.address})`)
    return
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

  // Process in batches to avoid nonce collision and respect concurrency limit
  for (let i = 0; i < tokens.length; i += MAX_CONCURRENT_CLAIMS) {
    const batch = tokens.slice(i, i + MAX_CONCURRENT_CLAIMS).filter((t): t is NonNullable<typeof t> => t !== null)
    await Promise.allSettled(batch.map((token) => claimOne(token, opts.dryRun ?? false)))
  }
}
