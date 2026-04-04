import React from 'react'
import { StatCard } from '../components/StatCard.js'

export function Overview({ state }: { state: any }) {
  const tokens = state?.tokens ?? []
  const active = tokens.filter((t: any) => t.status === 'active').length
  const dead = tokens.filter((t: any) => t.status === 'dead').length
  const totalFees = tokens.reduce((s: number, t: any) => s + (t.totalFeesClaimedETH ?? 0), 0)

  return (
    <div>
      <h2 className="text-xl font-bold mb-6">Overview</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard label="Active Tokens" value={active} />
        <StatCard label="Dead Tokens" value={dead} />
        <StatCard label="Total Fees" value={`${totalFees.toFixed(4)} ETH`} />
        <StatCard label="Total Deployed" value={tokens.length} />
      </div>
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
        <h3 className="text-sm font-semibold text-gray-400 mb-3">Recent Tokens</h3>
        <div className="space-y-2">
          {tokens.slice(0, 5).map((t: any) => (
            <div key={t.address} className="flex justify-between text-sm">
              <span className="text-purple-300">${t.symbol}</span>
              <span className="text-gray-400">{t.status}</span>
              <span className="text-gray-500">{t.totalFeesClaimedETH?.toFixed(4)} ETH</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
