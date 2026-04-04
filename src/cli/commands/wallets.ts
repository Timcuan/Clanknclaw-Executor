import { isAddress } from 'viem'
import Table from 'cli-table3'
import { trackedWallets } from '../../tracked-wallets.js'
import type { TrackedWallet } from '../../types.js'

export async function walletsListCli(globalOpts: { json?: boolean }): Promise<void> {
  const wallets = await trackedWallets.listAll()

  if (globalOpts.json) {
    console.log(JSON.stringify(wallets, null, 2))
    return
  }

  const table = new Table({
    head: ['Label', 'Address', 'Category', 'Tags', 'Used'],
  })
  for (const w of wallets) {
    table.push([
      w.label,
      `${w.address.slice(0, 10)}...`,
      w.category,
      w.tags.join(', '),
      String(w.usageCount),
    ])
  }
  console.log(table.toString())
  const poolSize = await trackedWallets.getPoolSize()
  if (poolSize < 20) {
    console.warn(`⚠️  Pool size (${poolSize}) is below recommended minimum of 20.`)
  }
}

export async function walletsAddCli(
  address: string,
  opts: { label?: string; category?: string; tags?: string },
): Promise<void> {
  if (!isAddress(address)) {
    console.error(`Invalid Ethereum address: ${address}`)
    process.exit(1)
  }

  const wallet: TrackedWallet = {
    address: address as `0x${string}`,
    label: opts.label ?? `${address.slice(0, 6)}...${address.slice(-4)}`,
    category: (opts.category ?? 'base_whale') as TrackedWallet['category'],
    tags: opts.tags ? opts.tags.split(',').map((t) => t.trim()) : [],
    lastUsed: 0,
    usageCount: 0,
  }
  await trackedWallets.addWallet(wallet)
  console.log(`✓ Added wallet: ${wallet.label} (${address})`)
}

export async function walletsRemoveCli(address: string): Promise<void> {
  await trackedWallets.removeWallet(address as `0x${string}`)
  console.log(`✓ Removed wallet: ${address}`)
}
