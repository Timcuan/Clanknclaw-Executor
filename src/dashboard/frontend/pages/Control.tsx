import React, { useState } from 'react'
import { apiFetch } from '../hooks/useApi.js'

const ACTIONS = [
  { id: 'pause', label: '⏸ Pause Agent', danger: false },
  { id: 'resume', label: '▶ Resume Agent', danger: false },
  { id: 'force_screener', label: '🔄 Force Screener Run', danger: false },
  { id: 'force_manager', label: '🔄 Force Manager Run', danger: false },
]

export function Control({ state }: { state: any }) {
  const [loading, setLoading] = useState<string | null>(null)
  const [log, setLog] = useState<string[]>([])

  const dispatch = async (action: string) => {
    setLoading(action)
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>('/api/control', {
        method: 'POST',
        body: JSON.stringify({ action }),
      })
      setLog(prev => [`[${new Date().toLocaleTimeString()}] ${action}: ${res.message ?? 'ok'}`, ...prev.slice(0, 19)])
    } catch (e: any) {
      setLog(prev => [`[${new Date().toLocaleTimeString()}] ${action}: ERROR — ${e.message}`, ...prev])
    } finally {
      setLoading(null)
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-6">Control</h2>
      <div className="grid grid-cols-2 gap-3 mb-6">
        {ACTIONS.map(a => (
          <button key={a.id} onClick={() => dispatch(a.id)} disabled={loading === a.id}
            className="px-4 py-3 bg-gray-800 hover:bg-gray-700 rounded text-sm disabled:opacity-50 text-left"
          >
            {loading === a.id ? '...' : a.label}
          </button>
        ))}
      </div>
      {log.length > 0 && (
        <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 font-mono text-xs space-y-1">
          {log.map((l, i) => <div key={i} className="text-gray-300">{l}</div>)}
        </div>
      )}
    </div>
  )
}
