import chalk from 'chalk'
import { getRandomUserAgent } from '../src/tools/screening.js'

const NITTER_INSTANCES = [
  'https://nitter.net',
  'https://nitter.cz',
  'https://nitter.it',
  'https://nitter.poast.org',
  'https://nitter.rawbit.ninja',
]

const TEST_QUERY = 'Base Ethereum'

async function checkNitter() {
  console.log(chalk.blue('🔍 Live Diagnostic: Nitter Instance Audit'))
  console.log(chalk.gray(`Query: ${TEST_QUERY}\n`))

  for (const instance of NITTER_INSTANCES) {
    const url = `${instance}/search/rss?q=${encodeURIComponent(TEST_QUERY)}`
    const start = Date.now()
    
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': getRandomUserAgent(),
          'Accept': 'application/xml',
        },
        signal: AbortSignal.timeout(8000),
      })
      
      const latency = Date.now() - start

      if (res.ok) {
        const text = await res.text()
        const items = (text.match(/<item>/g) || []).length
        console.log(`${chalk.green('✓')} ${instance.padEnd(30)} | Status: ${chalk.green('200')} | Latency: ${latency}ms | Items: ${items}`)
      } else {
        console.log(`${chalk.red('✗')} ${instance.padEnd(30)} | Status: ${chalk.red(res.status)} | Latency: ${latency}ms`)
      }
    } catch (err: unknown) {
      const latency = Date.now() - start
      const message = err instanceof Error ? err.message : String(err)
      console.log(`${chalk.red('✗')} ${instance.padEnd(30)} | Error: ${chalk.red(message)} | Latency: ${latency}ms`)
    }
  }
}

async function checkFarcaster() {
  console.log(chalk.blue('\n🔍 Live Diagnostic: Farcaster (Warpcast) Audit'))
  const query = '@clanker deploy'
  const params = new URLSearchParams({ q: query, limit: '2' })
  const url = `https://client.warpcast.com/v2/search-casts?${params}`
  
  try {
    const start = Date.now()
    const res = await fetch(url, {
      headers: { 'User-Agent': getRandomUserAgent(), 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    const latency = Date.now() - start

    if (res.ok) {
      const data = await res.json()
      const count = data.result?.casts?.length || 0
      console.log(`${chalk.green('✓')} Warpcast reachable | Status: ${chalk.green('200')} | Latency: ${latency}ms | Casts: ${count}`)
    } else {
      console.log(`${chalk.red('✗')} Warpcast unreachable | Status: ${chalk.red(res.status)}`)
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`${chalk.red('✗')} Warpcast error: ${message}`)
  }
}

async function checkRelay() {
  const relayUrl = process.env['EXECUTOR_RELAY_URL']
  if (!relayUrl) {
    console.log(chalk.gray('\n⚠️ EXECUTOR_RELAY_URL not set, skipping relay live check.'))
    return
  }

  console.log(chalk.blue('\n🔍 Live Diagnostic: Relay Interface Audit'))
  console.log(chalk.gray(`Target: ${relayUrl}`))

  try {
    const start = Date.now()
    const res = await fetch(relayUrl, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
    const latency = Date.now() - start

    if (res.ok) {
      const data = await res.json()
      console.log(`${chalk.green('✓')} Relay reachable | Status: ${chalk.green('200')} | Latency: ${latency}ms`)
      console.log(chalk.gray(`   Collector: ${data.collector} | Candidates: ${data.candidates?.length || 0}`))
    } else {
      console.log(`${chalk.red('✗')} Relay unreachable | Status: ${chalk.red(res.status)}`)
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.log(`${chalk.red('✗')} Relay error: ${message}`)
  }
}

async function run() {
  await checkNitter()
  await checkFarcaster()
  await checkRelay()
  console.log(chalk.blue('\n🏁 Diagnostic Complete.'))
}

run()
