import chalk from 'chalk'
import { fetchFarcasterDeploySignals } from '../src/tools/farcaster.js'
import { isExplicitXTagged } from '../src/discovery/base/lanes.js'

async function runLiveTest() {
  console.log(chalk.blue('🚀 Live Test: Farcaster xTag Detection'))
  console.log(chalk.gray('Fetching real-time casts from Warpcast...\n'))

  try {
    const signals = await fetchFarcasterDeploySignals()
    
    if (signals.length === 0) {
      console.log(chalk.yellow('⚠️ No live deployment intents found on Farcaster right now.'))
      console.log(chalk.gray('This is normal if there are no @clanker/@bankr mentions in the last few minutes.'))
      return
    }

    console.log(chalk.green(`✓ Found ${signals.length} live signals!\n`))

    for (const token of signals) {
      const isXTagged = isExplicitXTagged(token)
      const color = isXTagged ? chalk.magenta : chalk.cyan
      
      console.log(`${color('●')} ${chalk.bold(token.symbol)} (${token.name})`)
      console.log(chalk.gray(`  Address:  ${token.address}`))
      console.log(chalk.gray(`  Source:   ${token.source}`))
      console.log(chalk.gray(`  X-Source: ${token.xSignalSource || 'none'}`))
      console.log(chalk.gray(`  xTagged:  ${isXTagged ? chalk.green('YES') : chalk.red('NO')}`))
      console.log(chalk.gray(`  Tags:     ${(token.themeTags || []).join(', ')}`))
      console.log('')
    }

    const xTaggedCount = signals.filter(isExplicitXTagged).length
    console.log(chalk.blue(`📊 Summary: ${xTaggedCount}/${signals.length} signals qualified for xTagged lane.`))

  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(chalk.red(`✗ Live test failed: ${message}`))
  }
}

runLiveTest()
