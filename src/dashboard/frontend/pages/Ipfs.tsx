import React, { useEffect, useState } from 'react'
import { apiFetch } from '../hooks/useApi.js'

export function Ipfs() {
  const [status, setStatus] = useState<any>(null)
  const [cleaning, setCleaning] = useState(false)

  useEffect(() => {
    apiFetch<any>('/api/ipfs/status').then(setStatus).catch(console.error)
  }, [])

  const cleanup = async () => {
    setCleaning(true)
    try {
      await apiFetch('/api/ipfs/cleanup', { method: 'POST' })
      const updated = await apiFetch<any>('/api/ipfs/status')
      setStatus(updated)
    } finally {
      setCleaning(false)
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-4">IPFS</h2>
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
        {status ? (
          <>
            <div className="text-sm text-gray-300 mb-4">
              <div>Active Pinned: <span className="text-white">{status.activeTokens ?? 0}</span></div>
              <div>Dead (Cleanable): <span className="text-white">{status.deadPinnedTokens ?? 0}</span></div>
            </div>
            <button onClick={cleanup} disabled={cleaning || status.deadPinnedTokens === 0}
              className="px-4 py-2 bg-red-800 hover:bg-red-700 rounded text-sm disabled:opacity-50"
            >
              {cleaning ? 'Cleaning...' : 'Unpin Dead Tokens'}
            </button>
          </>
        ) : (
          <div className="text-gray-500">Loading...</div>
        )}
      </div>
    </div>
  )
}
