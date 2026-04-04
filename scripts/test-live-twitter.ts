import { fetchTwitterDeploySignals, peekTwitterDeploySignals } from '../src/tools/twitter.js'
import chalk from 'chalk'
import { loadEnvFile } from '../src/env.js'

async function runDiagnostic() {
  loadEnvFile()
  console.log(chalk.blue('🚀 Starting TwitterAPI.io Diagnostic...'))
  
  const apiKey = process.env['TWITTERAPI_IO_KEY']
  if (!apiKey) {
    console.log(chalk.red('✗ Error: TWITTERAPI_IO_KEY not set in .env'))
    return
  }
  
  try {
    console.log(chalk.gray('🔍 Peeking at recent mentions (no side effects)...'))
    const signals = await peekTwitterDeploySignals()
    
    if (signals.length === 0) {
      console.log(chalk.yellow('⚠ No recent @clanker or @bankrbot mentions found in the last 20 tweets.'))
      console.log(chalk.gray('  This is normal if there has been no recent activity.'))
    } else {
      console.log(chalk.green(`✓ Found ${signals.length} potential deployment signals:`))
      for (const s of signals) {
        const isXTag = s.themeTags?.some(t => t.startsWith('x_tag_'))
        console.log(`  - [${s.symbol}] ${s.name}`)
        console.log(`    URL: ${s.address}`)
        console.log(`    Detection: ${isXTag ? chalk.green('xTag Match') : 'Normal'}`)
        console.log('')
      }
    }
    
    console.log(chalk.green('✓ Diagnostic complete. TwitterAPI.io is reachable and parsing correctly.'))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(chalk.red(`✗ Diagnostic failed: ${message}`))
  }
}

runDiagnostic().catch(console.error)
