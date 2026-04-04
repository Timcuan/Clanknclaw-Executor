import chalk from 'chalk'
import { getRandomUserAgent } from '../src/tools/screening.js'

async function inspectLiveCasts() {
  console.log(chalk.blue('🔍 Live Inspector: Raw Farcaster (Warpcast) Feed'))
  console.log(chalk.gray('Fetching latest mentions of @clanker and @bankr...\n'))

  const queries = ['@clanker', '@bankr']
  
  for (const query of queries) {
    console.log(chalk.yellow(`--- Query: ${query} ---`))
    const params = new URLSearchParams({ q: query, limit: '5' })
    const url = `https://client.warpcast.com/v2/search-casts?${params}`

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': getRandomUserAgent(), 'Accept': 'application/json' },
        signal: AbortSignal.timeout(5000),
      })

      if (!res.ok) {
        console.log(chalk.red(`✗ Warpcast Error: ${res.status}`))
        continue
      }

      const data = await res.json()
      const casts = data.result?.casts || []

      if (casts.length === 0) {
        console.log(chalk.gray('  No recent casts found.'))
        continue
      }

      for (const cast of casts) {
        const text = cast.text || ''
        const lower = text.toLowerCase()
        const isXTag = lower.includes('clanker') || lower.includes('bankr')
        
        console.log(`${chalk.green('●')} ${chalk.bold(cast.author?.username || 'unknown')}:`)
        console.log(chalk.white(`  "${text.replace(/\n/g, ' ')}"`.substring(0, 100) + '...'))
        console.log(chalk.gray(`  Hash: ${cast.hash}`))
        console.log(chalk.gray(`  Detection: ${isXTag ? chalk.green('xTag Match') : 'Normal'}`))
        console.log('')
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      console.log(chalk.red(`✗ Error: ${message}`))
    }
  }
}

inspectLiveCasts()
