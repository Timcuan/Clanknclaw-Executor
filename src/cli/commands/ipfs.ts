import { state } from '../../state.js'
import { unpinFromPinata } from '../../tools/deployer.js'
import type { DeployedToken } from '../../types.js'

export async function ipfsStatusCli(): Promise<void> {
  const [active, dead] = await Promise.all([
    state.listTokens('active'),
    state.listTokens('dead'),
  ])

  const activeWithIpfs = active.filter((t) => t.ipfs)
  const deadPinned = dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt)

  // Load cache info
  let cacheEntries = 0
  try {
    // @ts-ignore - Bun global
    const raw = await Bun.file('data/pinata-cache.json').text()
    cacheEntries = Object.keys(JSON.parse(raw)).length
  } catch {
    // no cache yet
  }

  console.log(`Active tokens:  ${activeWithIpfs.length} (${activeWithIpfs.length * 2} pinned files)`)
  console.log(`Dead + pinned:  ${deadPinned.length} (${deadPinned.length * 2} files — run cleanup)`)
  console.log(`Cache entries:  ${cacheEntries} (${cacheEntries} uploads avoided)`)
}

export async function ipfsCleanupCli(): Promise<void> {
  const dead = await state.listTokens('dead')
  const toClean = dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt) as DeployedToken[]

  if (toClean.length === 0) {
    console.log('Nothing to clean up — all dead token assets already unpinned.')
    return
  }

  console.log(`Found ${toClean.length} dead tokens with pinned assets`)
  let freed = 0

  for (const token of toClean) {
    const ipfs = token.ipfs
    if (!ipfs) continue
    const { imageCid, metadataCid } = ipfs
    process.stdout.write(`Unpinning $${token.symbol}... `)
    try {
      await unpinFromPinata(imageCid)
      await unpinFromPinata(metadataCid)
      await state.updateToken(token.address, {
        ipfs: { ...ipfs, unpinnedAt: new Date().toISOString() },
      })
      freed += 2
      process.stdout.write('✓\n')
    } catch (err) {
      process.stdout.write(`✗ ${String(err)}\n`)
    }
  }

  console.log(`\nFreed: ${freed} files (${freed / 2} images + ${freed / 2} metadata)`)
}
