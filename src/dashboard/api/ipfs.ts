import { state } from '../../state.js'
import { unpinFromPinata } from '../../tools/deployer.js'
import { hub } from '../ws-hub.js'

export async function handleGetIpfsStatus(): Promise<Response> {
  const [active, dead] = await Promise.all([
    state.listTokens('active'),
    state.listTokens('dead'),
  ])

  let cacheEntries = 0
  try {
    // @ts-ignore - Bun global
    const raw = await Bun.file('data/pinata-cache.json').text()
    cacheEntries = Object.keys(JSON.parse(raw)).length
  } catch { /* no cache yet */ }

  return Response.json({
    activeTokens: active.filter((t) => t.ipfs).length,
    activePinnedFiles: active.filter((t) => t.ipfs).length * 2,
    deadPinnedTokens: dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt).length,
    cacheEntries,
  })
}

export async function handlePostIpfsCleanup(): Promise<Response> {
  const dead = await state.listTokens('dead')
  const toClean = dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt)

  // Run cleanup asynchronously, push progress via WS
  let freed = 0
  ;(async () => {
    hub.broadcast({ type: 'ipfs_cleanup_start', total: toClean.length })
    for (const token of toClean) {
      if (!token.ipfs) continue
      try {
        await unpinFromPinata(token.ipfs.imageCid)
        await unpinFromPinata(token.ipfs.metadataCid)
        await state.updateToken(token.address, {
          ipfs: { ...token.ipfs, unpinnedAt: new Date().toISOString() },
        })
        freed += 2
        hub.broadcast({ type: 'ipfs_cleanup_progress', freed, symbol: token.symbol })
      } catch (err) {
        hub.broadcast({ type: 'ipfs_cleanup_error', symbol: token.symbol, error: String(err) })
      }
    }
    hub.broadcast({ type: 'ipfs_cleanup_done', freed })
  })()

  return Response.json({ started: true, total: toClean.length })
}
