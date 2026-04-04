import { useEffect, useRef, useState } from 'react'

export function useWs<T>(url: string) {
  const [data, setData] = useState<T | null>(null)
  const [connected, setConnected] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    const ws = new WebSocket(url)
    wsRef.current = ws

    ws.onopen = () => setConnected(true)
    ws.onclose = () => setConnected(false)
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data)
        if (msg.type === 'state') setData(msg.payload)
        if (msg.type === 'patch') setData(prev => prev ? { ...prev, ...msg.payload } : msg.payload)
      } catch {}
    }

    return () => ws.close()
  }, [url])

  return { data, connected }
}
