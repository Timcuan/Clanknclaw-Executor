import { fetchOnchainFactorySignals } from '../src/discovery/base/factory-monitor.js'
import chalk from 'chalk'
import { loadEnvFile } from '../src/env.js'

async function runDiagnostic() {
  loadEnvFile()
  console.log(chalk.blue('🚀 Starting On-Chain Factory Monitoring Diagnostic...'))
  
  const rpcUrl = process.env['ALCHEMY_RPC'] || process.env['QUICKNODE_RPC']
  if (!rpcUrl) {
    console.log(chalk.red('✗ Error: No RPC URL (ALCHEMY_RPC or QUICKNODE_RPC) set in .env'))
    return
  }
  
  try {
    const lookback = 1000n // Look back 1000 blocks for recent activity
    console.log(chalk.gray(`🔍 Fetching Clanker logs from the last ${lookback} blocks...`))
    
    const signals = await fetchOnchainFactorySignals(lookback)
    
    if (signals.length === 0) {
      console.log(chalk.yellow('⚠ No recent TokenCreated events found. This is normal if there were no recent deployments.'))
    } else {
      console.log(chalk.green(`✓ Found ${signals.length} on-chain deployment signals:`))
      for (const s of signals) {
        console.log(`  - [${s.symbol}] ${s.name}`)
        console.log(`    Address: ${s.address}`)
        const ts = s.signalTimestamp ?? Date.now()
        console.log(`    Timestamp: ${new Date(ts).toLocaleString()}`)
        console.log('')
      }
    }
    
    console.log(chalk.green('✓ Factory Monitor diagnostic complete.'))
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(chalk.red(`✗ Diagnostic failed: ${message}`))
  }
}

runDiagnostic().catch(console.error)
