import React, { useEffect, useState } from 'react'
import { apiFetch } from '../hooks/useApi.js'

export function Config() {
  const [config, setConfig] = useState<any>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiFetch<any>('/api/config').then(setConfig).catch(console.error)
  }, [])

  const save = async () => {
    setSaving(true)
    try {
      await apiFetch('/api/config', { method: 'PATCH', body: JSON.stringify(config) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-4">Config</h2>
      <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
        <pre className="text-xs text-gray-300 overflow-auto max-h-[60vh]">
          {config ? JSON.stringify(config, null, 2) : 'Loading...'}
        </pre>
        <button onClick={save} disabled={saving}
          className="mt-4 px-4 py-2 bg-purple-700 hover:bg-purple-600 rounded text-sm disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>
    </div>
  )
}
