import { SessionStore, LoginRateLimiter, parseCookies, buildSetCookieHeader } from './auth.js'
import { hub } from './ws-hub.js'
import { handleGetConfig, handlePatchConfig } from './api/config.js'
import { handleGetTokens, handleGetToken } from './api/tokens.js'
import { handlePostControl } from './api/control.js'
import { handleGetIpfsStatus, handlePostIpfsCleanup } from './api/ipfs.js'
import { handleGetLogs } from './api/logs.js'

interface DashboardAppOptions {
  password: string
  port?: number
}

function getClientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '0.0.0.0'
}

export function buildDashboardApp(opts: DashboardAppOptions) {
  const sessions = new SessionStore()
  const rateLimiter = new LoginRateLimiter()

  async function authMiddleware(req: Request): Promise<Response | null> {
    const cookies = parseCookies(req.headers.get('cookie'))
    const sessionToken = cookies['session']
    if (sessionToken && sessions.validate(sessionToken)) return null // authenticated
    const url = new URL(req.url)
    return Response.redirect(new URL('/login', url.origin).toString(), 302)
  }

  async function handleRequest(req: Request): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname
    const method = req.method

    // Public routes
    if (path === '/login' && method === 'GET') {
      return new Response(loginHtml(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }

    if (path === '/login' && method === 'POST') {
      const ip = getClientIp(req)
      if (rateLimiter.isBlocked(ip)) {
        return new Response('Too many login attempts. Try again in 15 minutes.', { status: 429 })
      }
      const form = await req.formData()
      const password = form.get('password')
      if (password !== opts.password) {
        rateLimiter.recordFailure(ip)
        return new Response('Invalid password', { status: 401 })
      }
      rateLimiter.recordSuccess(ip)
      const token = sessions.create()
      const cookie = buildSetCookieHeader('session', token, 24 * 60 * 60)
      return new Response(null, {
        status: 302,
        headers: {
          Location: new URL('/', url.origin).toString(),
          'Set-Cookie': cookie,
        },
      })
    }

    if (path === '/logout' && method === 'POST') {
      const cookies = parseCookies(req.headers.get('cookie'))
      if (cookies['session']) sessions.invalidate(cookies['session'])
      return Response.redirect(new URL('/login', url.origin).toString(), 302)
    }

    // Auth gate for all other routes
    const authError = await authMiddleware(req)
    if (authError) return authError

    // API routes
    if (path === '/api/config') {
      if (method === 'GET') return handleGetConfig()
      if (method === 'PATCH') return handlePatchConfig(req)
    }
    if (path === '/api/tokens' && method === 'GET') return handleGetTokens(url)
    if (path.startsWith('/api/tokens/') && method === 'GET') {
      return handleGetToken(path.replace('/api/tokens/', ''))
    }
    if (path === '/api/control' && method === 'POST') return handlePostControl(req)
    if (path === '/api/ipfs/status' && method === 'GET') return handleGetIpfsStatus()
    if (path === '/api/ipfs/cleanup' && method === 'POST') return handlePostIpfsCleanup()
    if (path === '/api/logs' && method === 'GET') return handleGetLogs(url)

    // PWA manifest
    if (path === '/manifest.json' && method === 'GET') {
      // @ts-ignore - Bun global
      const manifestFile = Bun.file('src/dashboard/frontend/manifest.json')
      if (await manifestFile.exists()) {
        return new Response(await manifestFile.text(), {
          headers: { 'Content-Type': 'application/manifest+json' },
        })
      }
      return new Response('Not Found', { status: 404 })
    }

    // Frontend - serve index.html for all other GET routes (SPA)
    if (method === 'GET') {
      try {
        // @ts-ignore - Bun global
        const file = Bun.file('src/dashboard/frontend/index.html')
        if (await file.exists()) {
          return new Response(file, {
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
        }
      } catch { /* fallback to simple error */ }
      return new Response('Dashboard frontend not built', { status: 404 })
    }

    return new Response('Not Found', { status: 404 })
  }

  return {
    fetch: handleRequest,
    port: opts.port ?? 3000,
    websocket: {
      open(ws: WebSocket) {
        hub.register(ws)
      },
      close(ws: WebSocket) {
        hub.unregister(ws)
      },
      message() { /* no client-to-server messages expected for now */ }
    }
  }
}

let serverInstance: any = null

export async function startDashboard(opts: DashboardAppOptions): Promise<void> {
  const { startStateBroadcaster } = await import('./state-broadcaster.js')
  const app = buildDashboardApp(opts)
  
  // @ts-ignore - Bun global
  serverInstance = Bun.serve(app)
  
  startStateBroadcaster()
  console.log(`🚀 Dashboard running at http://localhost:${serverInstance.port}`)
}

export async function stopDashboard(): Promise<void> {
  const { stopStateBroadcaster } = await import('./state-broadcaster.js')
  if (serverInstance) {
    serverInstance.stop()
    serverInstance = null
  }
  stopStateBroadcaster()
}

function loginHtml(): string {
  return `
<!DOCTYPE html>
<html>
<head>
    <title>Clank n Claw - Dashboard Login</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        body { background: #0a0a0f; color: #e2e8f0; font-family: sans-serif; }
        .glass { background: rgba(30, 30, 40, 0.7); backdrop-filter: blur(10px); border: 1px solid rgba(255, 255, 255, 0.1); }
    </style>
</head>
<body class="flex items-center justify-center min-h-screen p-4">
    <div class="glass p-8 rounded-2xl w-full max-w-sm shadow-2xl">
        <div class="mb-8 text-center">
            <h1 class="text-2xl font-bold tracking-tight text-white mb-2">✦ EXECUTOR</h1>
            <p class="text-slate-400 text-sm">Operator Authentication Required</p>
        </div>
        <form action="/login" method="POST" class="space-y-6">
            <div>
                <label class="block text-xs font-semibold text-slate-500 uppercase tracking-widest mb-2">Access Password</label>
                <input type="password" name="password" required autofocus
                    class="w-full bg-slate-900/50 border border-slate-700 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-white placeholder-slate-600 transistion-all"
                    placeholder="••••••••">
            </div>
            <button type="submit" 
                class="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-3 rounded-lg transition-all shadow-lg shadow-indigo-500/20 active:scale-[0.98]">
              Unlock Dashboard
            </button>
        </form>
    </div>
</body>
</html>
`
}
