import { describe, it, expect, vi } from 'vitest'
import { WsHub } from './ws-hub.js'

function makeWs() {
  return { send: vi.fn(), readyState: 1 /* OPEN */ } as unknown as WebSocket
}

describe('WsHub', () => {
  it('registers and broadcasts to connected clients', () => {
    const hub = new WsHub()
    const ws1 = makeWs()
    const ws2 = makeWs()
    hub.register(ws1)
    hub.register(ws2)
    hub.broadcast({ type: 'ping' })
    expect(ws1.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping' }))
    expect(ws2.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping' }))
  })

  it('removes closed clients on broadcast', () => {
    const hub = new WsHub()
    const ws = { send: vi.fn(), readyState: 3 /* CLOSED */ } as unknown as WebSocket
    hub.register(ws)
    hub.broadcast({ type: 'ping' })
    expect(ws.send).not.toHaveBeenCalled()
    expect(hub.clientCount()).toBe(0)
  })

  it('unregisters a client', () => {
    const hub = new WsHub()
    const ws = makeWs()
    hub.register(ws)
    hub.unregister(ws)
    hub.broadcast({ type: 'ping' })
    expect(ws.send).not.toHaveBeenCalled()
  })
})
