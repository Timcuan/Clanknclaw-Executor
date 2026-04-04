import React from 'react'

const NAV_ITEMS = [
  { id: 'overview', label: '📊 Overview' },
  { id: 'tokens', label: '🪙 Tokens' },
  { id: 'screener', label: '🔍 Screener' },
  { id: 'logs', label: '📋 Logs' },
  { id: 'config', label: '⚙️ Config' },
  { id: 'ipfs', label: '📦 IPFS' },
  { id: 'control', label: '🎛️ Control' },
]

export function Layout({ page, setPage, connected, children }: {
  page: string
  setPage: (p: string) => void
  connected: boolean
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 flex">
      <aside className="w-52 bg-gray-900 border-r border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-lg font-bold text-purple-400">⚡ Executor</h1>
          <div className={`text-xs mt-1 ${connected ? 'text-green-400' : 'text-red-400'}`}>
            {connected ? '● Live' : '○ Disconnected'}
          </div>
        </div>
        <nav className="flex-1 p-2">
          {NAV_ITEMS.map(item => (
            <button
              key={item.id}
              onClick={() => setPage(item.id)}
              className={`w-full text-left px-3 py-2 rounded text-sm mb-1 transition-colors ${
                page === item.id
                  ? 'bg-purple-700 text-white'
                  : 'text-gray-400 hover:bg-gray-800 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="flex-1 p-6 overflow-auto">{children}</main>
    </div>
  )
}
