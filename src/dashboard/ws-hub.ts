export type WsMessage = Record<string, unknown>

export class WsHub {
  private clients = new Set<WebSocket>()

  register(ws: WebSocket): void {
    this.clients.add(ws)
  }

  unregister(ws: WebSocket): void {
    this.clients.delete(ws)
  }

  broadcast(message: WsMessage): void {
    const payload = JSON.stringify(message)
    for (const ws of this.clients) {
      if (ws.readyState !== 1) { // 1 = OPEN
        this.clients.delete(ws)
        continue
      }
      try {
        ws.send(payload)
      } catch {
        this.clients.delete(ws)
      }
    }
  }

  clientCount(): number {
    return this.clients.size
  }
}

// Singleton hub shared across the dashboard server
export const hub = new WsHub()
