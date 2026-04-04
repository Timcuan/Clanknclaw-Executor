import React, { useState } from 'react'
import { Badge } from '../components/Badge.js'

export function Tokens({ state }: { state: any }) {
  const [filter, setFilter] = useState<'all' | 'active' | 'dead'>('all')
  const tokens = (state?.tokens ?? []).filter((t: any) =>
    filter === 'all' ? true : t.status === filter
  )

  return (
    <div>
      <div className="flex items-center gap-4 mb-6">
        <h2 className="text-xl font-bold">Tokens</h2>
        <div className="flex gap-2">
          {(['all', 'active', 'dead'] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded text-sm ${filter === f ? 'bg-purple-700' : 'bg-gray-800'}`}
            >{f}</button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {tokens.map((t: any) => (
          <div key={t.address} className="bg-gray-900 border border-gray-800 rounded-lg p-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="font-bold text-purple-300">${t.symbol}</span>
                <span className="text-gray-400 text-sm ml-2">{t.name}</span>
              </div>
              <Badge label={t.status} variant={t.status === 'active' ? 'green' : t.status === 'dead' ? 'red' : 'yellow'} />
            </div>
            <div className="text-xs text-gray-500 mt-2 font-mono">{t.address}</div>
            <div className="flex gap-4 mt-2 text-sm text-gray-400">
              <span>Source: {t.sourceChain}</span>
              <span>Fees: {t.totalFeesClaimedETH?.toFixed(4)} ETH</span>
            </div>
          </div>
        ))}
        {tokens.length === 0 && <div className="text-gray-500 text-center py-8">No tokens</div>}
      </div>
    </div>
  )
}
