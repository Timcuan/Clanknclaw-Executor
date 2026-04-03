import Table from 'cli-table3'
import { readFile, writeFile } from 'node:fs/promises'
import { state } from '../../state.js'
import { tokenRow } from '../format.js'

export async function tokensListCli(
  opts: { status?: string },
  globalOpts: { json?: boolean },
): Promise<void> {
  const tokens = await state.listTokens(opts.status as 'active' | 'dead' | 'pending' | undefined)

  if (globalOpts.json) {
    console.log(JSON.stringify(tokens, null, 2))
    return
  }

  if (tokens.length === 0) {
    console.log('No tokens found.')
    return
  }

  const table = new Table({
    head: ['Symbol', 'Address', 'Status', 'Volume 24h', 'Fees Claimed', 'Deployed'],
  })
  for (const token of tokens) {
    table.push(tokenRow(token))
  }
  console.log(table.toString())
  console.log(`Total: ${tokens.length} tokens`)
}

export async function tokensShowCli(
  address: string,
  globalOpts: { json?: boolean },
): Promise<void> {
  const token = await state.getToken(address as `0x${string}`)
  if (!token) {
    console.error(`Token not found: ${address}`)
    process.exit(1)
  }

  if (globalOpts.json) {
    console.log(JSON.stringify(token, null, 2))
    return
  }

  const table = new Table({ head: ['Field', 'Value'] })
  const fields: Array<[string, unknown]> = [
    ['Name', token.name],
    ['Symbol', token.symbol],
    ['Address', token.address],
    ['Status', token.status],
    ['Source Chain', token.sourceChain],
    ['Source Symbol', token.sourceTokenSymbol],
    ['Token Admin', token.tokenAdmin],
    ['Tracked Wallet', token.trackedWalletLabel],
    ['Signal', token.triggerSignal],
    ['Volume 24h', `$${token.volume24h.toLocaleString()}`],
    ['Total Fees', `${token.totalFeesClaimedETH.toFixed(6)} ETH`],
    ['Deployed', new Date(token.deployedAt).toLocaleString()],
    ['Tx Hash', token.txHash],
  ]
  for (const [k, v] of fields) table.push([k, String(v)])
  console.log(table.toString())
}

export async function tokensBlacklistCli(address: string): Promise<void> {
  const raw = await readFile('data/token-blacklist.json', 'utf-8').catch(() => '[]')
  const list = JSON.parse(raw) as string[]
  if (!list.includes(address.toLowerCase())) {
    list.push(address.toLowerCase())
    await writeFile('data/token-blacklist.json', JSON.stringify(list, null, 2))
    console.log(`✓ Blacklisted: ${address}`)
  } else {
    console.log('Already blacklisted.')
  }
}
