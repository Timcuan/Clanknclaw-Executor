import React, { useEffect, useState } from 'react'
import { apiFetch } from '../hooks/useApi.js'

export function Logs() {
  const [lines, setLines] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiFetch<{ lines: string[] }>('/api/logs')
      .then(d => setLines(d.lines ?? []))
      .catch(() => setLines(['Failed to load logs']))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div>
      <h2 className="text-xl font-bold mb-4">Logs</h2>
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-4 font-mono text-xs h-[70vh] overflow-auto">
        {loading ? (
          <div className="text-gray-500">Loading...</div>
        ) : (
          lines.map((line, i) => <div key={i} className="text-gray-300 leading-5">{line}</div>)
        )}
      </div>
    </div>
  )
}
