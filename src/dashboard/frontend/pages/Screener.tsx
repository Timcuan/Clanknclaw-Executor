import React from 'react'

export function Screener({ state }: { state: any }) {
  const candidates = state?.screenerCandidates ?? []
  const lastRun = state?.lastScreenerRun

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Screener</h2>
      {lastRun && <p className="text-xs text-gray-500 mb-6">Last run: {new Date(lastRun).toLocaleString()}</p>}
      <div className="space-y-3">
        {candidates.map((c: any, i: number) => (
          <div key={i} className="bg-gray-900 border border-gray-800 rounded-lg p-4">
            <div className="flex justify-between">
              <span className="font-bold text-purple-300">${c.symbol}</span>
              <span className="text-sm text-gray-400">{c.selectionVerdict ?? 'pending'}</span>
            </div>
            <div className="text-xs text-gray-500 mt-1">
              Chain: {c.chain} | Vol1h: ${c.volume1h?.toLocaleString()} | Score: {c.signalScore ?? '-'}
            </div>
            {c.selectionRationale && (
              <p className="text-xs text-gray-400 mt-2 italic">{c.selectionRationale}</p>
            )}
          </div>
        ))}
        {candidates.length === 0 && <div className="text-gray-500 text-center py-8">No candidates</div>}
      </div>
    </div>
  )
}
