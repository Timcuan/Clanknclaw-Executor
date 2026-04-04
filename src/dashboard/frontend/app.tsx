import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity, BarChart3, Settings, Shield,
  Terminal, Trash2, Wallet,
  AlertCircle, CheckCircle2,
  Power, RefreshCw,
  LogOut, Database, Globe, Zap,
  ArrowUpRight, ArrowDownRight, History, Share2,
  Search, SlidersHorizontal
} from 'lucide-react'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { useWs } from './hooks/useWs.js'
import { Overview } from './pages/Overview.js'
import { Tokens as TokensPage2 } from './pages/Tokens.js'
import { Screener } from './pages/Screener.js'
import { Logs as LogsPage2 } from './pages/Logs.js'
import { Config } from './pages/Config.js'
import { Ipfs as IpfsPage2 } from './pages/Ipfs.js'
import { Control } from './pages/Control.js'

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const PAGES = ['Overview', 'Rewards', 'Whales', 'Tokens', 'Screener', 'Logs', 'AI Config', 'IPFS', 'Control'] as const
type Page = (typeof PAGES)[number]

interface SystemState {
    updatedAt: number
    wallet: { address: string; eth: number; usd: number }
    rewards: { totalEthEarned: number; pendingEth: number; activeDeploys: number; deadDeploys: number }
    agents: { screener: any; manager: any }
    tokens: { activeCount: number; deadCount: number; pendingCount: number }
    health: { telegram: string; relay: string }
    flow: { candidates: any[]; generatedAt: number; laneSummary: any }
}

// --- Hook: System State & WebSocket ---
function useSystemState() {
    const [state, setState] = useState<SystemState | null>(null)
    const [lastUpdated, setLastUpdated] = useState<number>(Date.now())
    const [wsStatus, setWsStatus] = useState<'connecting' | 'open' | 'closed'>('connecting')
    const wsRef = useRef<WebSocket | null>(null)

    const fetchState = async () => {
        try {
            const res = await fetch('/api/tokens')
            const tokens = await res.json()
            const configRes = await fetch('/api/config')
            const config = await configRes.json()
            setState((prev: any) => ({
                ...prev,
                tokens: {
                    activeCount: tokens.filter((t: any) => t.status === 'active').length,
                },
                config
            }))
        } catch (err) { console.error('Fallback fetch failed', err) }
    }

    useEffect(() => {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        const ws = new WebSocket(`${protocol}//${window.location.host}`)
        wsRef.current = ws

        ws.onopen = () => setWsStatus('open')
        ws.onclose = () => setWsStatus('closed')
        ws.onmessage = (e) => {
            const msg = JSON.parse(e.data)
            if (msg.type === 'state_update') {
               setState(msg.payload)
               setLastUpdated(Date.now())
            }
        }

        fetchState()
        return () => ws.close()
    }, [])

    return { state, status: wsStatus, lastUpdated }
}

// --- Component: Sidebar ---
function Sidebar({ activePage, setPage }: { activePage: Page, setPage: (p: Page) => void }) {
    const NAV_ITEMS: { label: Page, icon: any }[] = [
        { label: 'Overview', icon: Activity },
        { label: 'Rewards', icon: Wallet },
        { label: 'Whales', icon: Globe },
        { label: 'Tokens', icon: BarChart3 },
        { label: 'Screener', icon: Search },
        { label: 'Logs', icon: Terminal },
        { label: 'AI Config', icon: Settings },
        { label: 'IPFS', icon: Database },
        { label: 'Control', icon: SlidersHorizontal },
    ]

    return (
        <aside className="w-64 glass flex flex-col h-full z-10">
            <div className="p-6 border-b border-white/5">
                <h1 className="text-xl font-bold tracking-tighter text-white flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-[10px]">✦</span>
                    EXECUTOR
                </h1>
            </div>
            
            <nav className="flex-1 px-4 py-6 space-y-1">
                {NAV_ITEMS.map((item) => (
                    <button
                        key={item.label}
                        type="button"
                        onClick={() => setPage(item.label)}
                        className={cn(
                            "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all font-medium text-sm",
                            activePage === item.label 
                                ? "bg-primary/10 text-primary border border-primary/20 shadow-[0_0_20px_-10px_rgba(139,92,246,0.3)]" 
                                : "text-muted-foreground hover:bg-white/5 hover:text-white"
                        )}
                    >
                        <item.icon size={18} />
                        {item.label}
                    </button>
                ))}
            </nav>

            <div className="p-4 mt-auto">
                <form action="/logout" method="POST">
                    <button type="submit" className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-muted-foreground hover:bg-red-500/10 hover:text-red-400 transition-colors text-xs font-bold uppercase tracking-widest">
                        <LogOut size={16} />
                        Disconnect
                    </button>
                </form>
            </div>
        </aside>
    )
}

// --- Page: Overview ---
function OverviewPage({ state }: { state: SystemState }) {
    const stats = [
        { label: 'Active Tokens', value: state.tokens?.activeCount ?? 0, icon: Activity, color: 'text-indigo-400' },
        { label: 'LP Fee Alpha', value: `${state.rewards?.totalEthEarned?.toFixed(4) ?? 0} ETH`, subVal: 'LIFETIME HARVEST', icon: Zap, color: 'text-amber-400' },
        { label: 'Pending Rewards', value: `${state.rewards?.pendingEth?.toFixed(4) ?? 0} ETH`, subVal: 'CLAIMABLE NOW', icon: History, color: 'text-emerald-400' },
        { label: 'Sniper Captures', value: `${state.rewards?.deadDeploys ?? 0}`, subVal: 'COMPLETED CYCLES', icon: CheckCircle2, color: 'text-sky-400' },
    ]

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {stats.map((stat) => (
                    <div key={stat.label} className="glass p-6 rounded-2xl group hover:border-white/10 transition-all">
                        <div className="flex justify-between items-start mb-4">
                            <div className={cn("p-2.5 rounded-xl bg-white/5", stat.color)}>
                                <stat.icon size={20} />
                            </div>
                        </div>
                        <h3 className="text-muted-foreground text-xs font-bold uppercase tracking-widest mb-1">{stat.label}</h3>
                        <div className="text-2xl font-bold text-white tracking-tight">{stat.value}</div>
                        {stat.subVal && <p className="text-[10px] text-muted-foreground font-medium mt-1 uppercase tracking-wider">{stat.subVal}</p>}
                    </div>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 glass rounded-2xl p-6">
                    <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                        <Activity size={18} className="text-primary" />
                        Live Operations
                    </h2>
                    <div className="space-y-4">
                        <AgentControlCard agent="screener" state={state.agents?.screener} />
                        <AgentControlCard agent="manager" state={state.agents?.manager} />
                    </div>
                </div>
                
                <div className="glass rounded-2xl p-6">
                    <h2 className="text-lg font-semibold mb-6 flex items-center gap-2">
                        <Shield size={18} className="text-indigo-400" />
                        Cluster Health
                    </h2>
                    <div className="space-y-3">
                         <HealthItem label="Telegram Gateway" status={state.health?.telegram} />
                         <HealthItem label="Base Chain Relay" status={state.health?.relay} />
                    </div>
                </div>
            </div>
        </div>
    )
}

function AgentControlCard({ agent, state }: { agent: string, state: any }) {
    const [loading, setLoading] = useState(false)
    
    const trigger = async (action: string) => {
        setLoading(true)
        try {
            await fetch('/api/control', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ target: agent, action })
            })
        } catch (e: any) { console.error('Control failure') }
        setLoading(false)
    }

    return (
        <div className="flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/5 hover:border-white/10 transition-all">
            <div className="flex items-center gap-4">
                <div className={cn("w-2 h-2 rounded-full", state?.enabled ? "bg-green-500 animate-pulse" : "bg-slate-500")} />
                <div>
                    <h4 className="font-semibold text-sm capitalize">{agent} Phase</h4>
                    <p className="text-xs text-muted-foreground">Interval: {Math.round((state?.intervalMs ?? 0) / 60000)}m • Last run: {state?.lastRunAt ? new Date(state.lastRunAt).toLocaleTimeString() : 'Never'}</p>
                </div>
            </div>
            <div className="flex gap-2">
                <button 
                  type="button"
                  disabled={loading}
                  onClick={() => trigger(state?.enabled ? 'pause' : 'resume')}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 transition-colors text-muted-foreground hover:text-white disabled:opacity-50"
                  title={state?.enabled ? 'Pause' : 'Resume'}
                >
                    <Power size={18} />
                </button>
                <button 
                  type="button"
                  disabled={loading}
                  onClick={() => trigger('run_now')}
                  className="p-2 rounded-lg bg-primary hover:bg-primary/80 transition-colors text-white disabled:opacity-50"
                  title="Run Now"
                >
                    <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>
        </div>
    )
}

function HealthItem({ label, status }: { label: string, status: string }) {
    const isOk = status === 'ok' || status === 'running'
    return (
        <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
            <span className="text-sm text-slate-400">{label}</span>
            <div className="flex items-center gap-2">
                <span className={cn("text-[10px] font-bold uppercase tracking-widest", isOk ? "text-emerald-500" : "text-amber-500")}>
                    {status ?? 'Unknown'}
                </span>
                {isOk ? <CheckCircle2 size={14} className="text-emerald-500" /> : <AlertCircle size={14} className="text-amber-500" />}
            </div>
        </div>
    )
}

// --- Page: Rewards (Vault) ---
function RewardsPage() {
    const [active, setActive] = useState<any[]>([])
    const [history, setHistory] = useState<any[]>([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const load = async () => {
            const [r1, r2] = await Promise.all([
                fetch('/api/tokens?status=active'),
                fetch('/api/tokens?status=dead')
            ])
            const d1 = await r1.json()
            const d2 = await r2.json()
            setActive(d1.filter((t: any) => t.totalFeesClaimedETH > 0 || (Date.now() - t.deployedAt < 86400000)))
            setHistory(d2.filter((t: any) => (t.totalFeesClaimedETH ?? 0) > 0))
            setLoading(false)
        }
        load()
    }, [])

    return (
        <div className="space-y-12 animate-in fade-in slide-in-from-right-4 duration-500">
            <section className="space-y-6">
                <div className="flex justify-between items-end">
                    <div>
                        <h2 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                             <Wallet size={24} className="text-amber-400" /> Active Yield
                        </h2>
                        <p className="text-muted-foreground text-sm">Real-time LP fee harvesting across active deployments.</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                    {loading ? (
                        <div className="p-12 text-center text-muted-foreground animate-pulse">Monitoring factory rewards...</div>
                    ) : active.length === 0 ? (
                        <div className="glass p-12 text-center rounded-2xl border-dashed border-white/5">
                            <p className="text-muted-foreground text-sm">No active yield-generating deployments.</p>
                        </div>
                    ) : active.map(token => {
                        return (
                            <div key={token.address} className="glass p-5 rounded-2xl flex items-center justify-between group hover:border-white/10 transition-all border-l-4 border-l-amber-500">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-lg font-bold border border-amber-500/20">
                                        {token.symbol[0]}
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-white group-hover:text-amber-400 transition-colors">${token.symbol}</h3>
                                        <div className="flex items-center gap-2 text-[10px] uppercase font-bold tracking-wider text-slate-500">
                                            <span>Volume (24h): {token.volume24h?.toFixed(2)} ETH</span>
                                            <span className="w-1 h-1 rounded-full bg-slate-700" />
                                            <span>Deployed {new Date(token.deployedAt).toLocaleDateString()}</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="flex items-center justify-end gap-1 font-bold text-xl tracking-tight text-emerald-400 font-mono">
                                        <ArrowUpRight size={18} />
                                        {token.totalFeesClaimedETH?.toFixed(4)} ETH
                                    </div>
                                    <div className="text-[9px] uppercase font-bold text-slate-500 tracking-widest mt-1">Total Fees Harvested</div>
                                </div>
                            </div>
                        )
                    })}
                </div>
            </section>

            <section className="space-y-6">
                <div className="flex justify-between items-end border-t border-white/5 pt-12">
                    <div>
                        <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                             <History size={20} className="text-indigo-400" /> Harvest Ledger
                        </h2>
                        <p className="text-muted-foreground text-sm">Historical LP fee extraction from completed cycles.</p>
                    </div>
                </div>

                <div className="glass rounded-2xl overflow-hidden border-white/5">
                    <table className="w-full text-left">
                        <thead className="bg-white/5 border-b border-white/5 text-[10px] uppercase tracking-widest text-slate-500 font-bold">
                            <tr>
                                <th className="px-6 py-4">Symbol</th>
                                <th className="px-6 py-4">Total Volume</th>
                                <th className="px-6 py-4">Fees Gathered (ETH)</th>
                                <th className="px-6 py-4">Duration</th>
                                <th className="px-6 py-4 text-right">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {history.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground text-sm italic">Archive empty...</td>
                                </tr>
                            ) : history.map(token => {
                                const durationDays = Math.floor((Date.now() - token.deployedAt) / 86400000)
                                return (
                                    <tr key={token.address} className="hover:bg-white/[0.02] transition-colors">
                                        <td className="px-6 py-4 font-bold text-white">${token.symbol}</td>
                                        <td className="px-6 py-4 font-mono text-xs">{token.volume24h?.toFixed(2)} ETH</td>
                                        <td className="px-6 py-4 font-mono text-xs text-emerald-400">{token.totalFeesClaimedETH?.toFixed(4)}</td>
                                        <td className="px-6 py-4 text-xs text-slate-500">{durationDays} Days</td>
                                        <td className="px-6 py-4 text-right">
                                             <span className="text-[9px] uppercase font-bold px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500">Retired</span>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    )
}

// --- Page: Tokens ---
function TokensPage() {
    const [tokens, setTokens] = useState<any[]>([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        fetch('/api/tokens?status=active').then(r => r.json()).then(d => {
            setTokens(d)
            setLoading(false)
        })
    }, [])

    return (
        <div className="glass rounded-2xl overflow-hidden animate-in fade-in scale-95 duration-500">
            <div className="p-6 border-b border-white/5 flex justify-between items-center bg-white/[0.02]">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Database size={18} className="text-indigo-400" />
                    Autonomous Registry
                </h2>
                <div className="text-xs text-muted-foreground uppercase tracking-widest font-semibold">{tokens.length} Active Pairings</div>
            </div>
            
            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="border-b border-white/5 text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
                            <th className="px-6 py-4">Symbol</th>
                            <th className="px-6 py-4">Contract Address</th>
                            <th className="px-6 py-4">Market Cap</th>
                            <th className="px-6 py-4">Vol (24h)</th>
                            <th className="px-6 py-4 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {loading ? (
                             [1,2,3].map(i => <tr key={i} className="animate-pulse"><td colSpan={5} className="p-8"></td></tr>)
                        ) : tokens.map(token => (
                            <tr key={token.address} className="hover:bg-white/[0.02] transition-colors group">
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-[10px] border border-primary/30 font-bold">{token.symbol.slice(0,2)}</div>
                                        <div>
                                            <div className="font-semibold text-white group-hover:text-primary transition-colors">${token.symbol}</div>
                                            <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{token.name.slice(0, 20)}</div>
                                        </div>
                                    </div>
                                </td>
                                <td className="px-6 py-4 font-mono text-[11px] text-slate-500 truncate max-w-[120px]">{token.address}</td>
                                <td className="px-6 py-4 font-semibold text-emerald-400">${Math.round((token.volume24h || 0) * 15).toLocaleString()}</td>
                                <td className="px-6 py-4 text-slate-400 tracking-tight">{token.volume24h?.toFixed(2)} ETH</td>
                                <td className="px-6 py-4 text-right">
                                    <a href={`https://gmgn.ai/base/token/${token.address}`} target="_blank" rel="noopener noreferrer" className="p-2 hover:text-white transition-colors">
                                        <Globe size={16} />
                                    </a>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

// --- Page: Whales (Premium Flow) ---
function WhalesPage({ state }: { state: SystemState }) {
    const candidates = state.flow?.candidates ?? []
    
    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
             <div className="flex justify-between items-end">
                <div>
                    <h2 className="text-3xl font-bold text-white tracking-tighter flex items-center gap-3">
                         <Globe size={28} className="text-cyan-400 animate-pulse" /> The Whale Portal
                    </h2>
                    <p className="text-muted-foreground text-sm font-medium">Real-time surveillance of high-intent Base alpha flow.</p>
                </div>
                <div className="flex gap-4">
                    <div className="glass px-4 py-2 rounded-xl border-cyan-500/20">
                        <div className="text-[10px] font-bold text-cyan-500 uppercase tracking-widest mb-0.5">Whale Clusters</div>
                        <div className="text-xl font-bold text-white">{state.flow?.laneSummary?.smartWalletIn ?? 0} Detected</div>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                 {candidates.length === 0 ? (
                    <div className="lg:col-span-3 glass p-20 text-center rounded-[2.5rem] border-dashed border-white/10">
                        <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-6">
                            <Activity size={32} className="text-slate-700" />
                        </div>
                        <p className="text-muted-foreground text-lg font-medium italic">Synchronizing whale lane frequencies...</p>
                    </div>
                ) : (
                    candidates.map((token, i) => {
                        const isWhaleCluster = token.reasonCodes?.includes('whale_cluster')
                        const whaleCount = token.whaleCount ?? 0
                        
                        return (
                            <div key={`${token.address}-${i}`} className={cn(
                                "glass p-6 rounded-[2rem] flex flex-col gap-6 group transition-all duration-500 border-white/5 relative overflow-hidden",
                                isWhaleCluster ? "border-cyan-500/40 shadow-[0_0_40px_-15px_rgba(6,182,212,0.3)] bg-cyan-500/[0.03]" : "hover:border-white/20 hover:bg-white/[0.02]"
                            )}>
                                {isWhaleCluster && (
                                    <div className="absolute top-0 right-0 p-3">
                                        <div className="bg-cyan-500 text-black text-[10px] font-black px-2 py-0.5 rounded-full animate-bounce">ALPHA CLUSTER</div>
                                    </div>
                                )}

                                <div className="flex items-center gap-4">
                                    <div className={cn(
                                        "w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-black border transition-all duration-500",
                                        isWhaleCluster ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/40" : "bg-white/5 text-white border-white/10"
                                    )}>
                                        {token.symbol[0]}
                                    </div>
                                    <div className="flex-1">
                                        <div className="flex items-center gap-2">
                                            <h3 className="font-black text-xl text-white tracking-tight">${token.symbol}</h3>
                                            <span className="text-[10px] bg-white/5 px-2 py-0.5 rounded text-slate-500 font-bold">{token.baseFactory}</span>
                                        </div>
                                        <p className="text-xs text-muted-foreground font-medium truncate max-w-[150px]">{token.name}</p>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <div className="flex justify-between items-center bg-white/5 p-3 rounded-2xl">
                                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Confidence Score</div>
                                        <div className={cn("font-bold text-sm", token.signalScore > 100 ? "text-cyan-400" : "text-emerald-400")}>{token.signalScore} / 150</div>
                                    </div>
                                    
                                    <div className="flex flex-wrap gap-1.5 px-1">
                                        {token.reasonCodes?.map((code: string) => (
                                            <span key={code} className={cn(
                                                "text-[9px] font-black px-2 py-0.5 rounded-md uppercase tracking-tight",
                                                code.includes('whale') ? "bg-cyan-500/20 text-cyan-400 border border-cyan-500/30" : "bg-white/10 text-slate-400"
                                            )}>
                                                {code.replace(/_/g, ' ')}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="mt-auto pt-4 border-t border-white/5 flex items-center justify-between">
                                    <div className="flex -space-x-2">
                                        {[...Array(Math.min(whaleCount, 5))].map((_, i) => (
                                            <div key={i} className="w-6 h-6 rounded-full bg-cyan-500 border-2 border-[#0a0a0f] flex items-center justify-center text-[8px] font-bold text-black" title="Whale Detected">W</div>
                                        ))}
                                        {whaleCount > 5 && <div className="w-6 h-6 rounded-full bg-slate-800 border-2 border-[#0a0a0f] flex items-center justify-center text-[8px] font-bold">+{whaleCount - 5}</div>}
                                    </div>
                                    <div className="text-[11px] font-bold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded-lg border border-emerald-400/20 capitalize">
                                        {token.deployUrgency} deploy
                                    </div>
                                </div>
                            </div>
                        )
                    })
                )}
            </div>
            
            <div className="lg:col-span-3 glass p-6 rounded-[2rem] border-white/5 overflow-hidden">
                <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                    <Shield size={16} className="text-indigo-400" /> Lane Frequencies
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <LaneCard label="New Pairs" value={state.flow?.laneSummary?.newPair ?? 0} color="emerald" />
                    <LaneCard label="Volume Burst" value={state.flow?.laneSummary?.volumeBurst ?? 0} color="amber" />
                    <LaneCard label="Whale Entries" value={state.flow?.laneSummary?.smartWalletIn ?? 0} color="cyan" />
                    <LaneCard label="X Deploy Signals" value={state.flow?.laneSummary?.xTagged ?? 0} color="sky" />
                </div>
            </div>
        </div>
    )
}

function LaneCard({ label, value, color }: { label: string, value: number, color: string }) {
    const colors: any = {
        emerald: "text-emerald-400 bg-emerald-400/10 border-emerald-400/20",
        amber: "text-amber-400 bg-amber-400/10 border-amber-400/20",
        cyan: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20",
        sky: "text-sky-400 bg-sky-400/10 border-sky-400/20",
    }
    return (
        <div className={cn("p-4 rounded-2xl border text-center transition-all hover:scale-105", colors[color])}>
            <div className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-1">{label}</div>
            <div className="text-2xl font-black">{value}</div>
        </div>
    )
}


// --- Page: Logs ---
function LogsPage() {
    const [logs, setLogs] = useState<string[]>([])
    const scrollRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const load = () => fetch('/api/logs?n=100').then(r => r.json()).then(d => setLogs(d.lines))
        load()
        const interval = setInterval(load, 2000)
        return () => clearInterval(interval)
    }, [])

    useEffect(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }, [])

    return (
        <div className="glass rounded-2xl flex flex-col h-[calc(100vh-10rem)] shadow-2xl border-primary/10">
             <div className="p-4 border-b border-white/5 bg-white/[0.02] flex items-center justify-between">
                <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-widest font-bold text-slate-500">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    Terminal_Output.log
                </div>
            </div>
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 font-mono text-[11px] space-y-0.5 scroll-smooth">
                {logs.map((log, i) => (
                    <div key={`${i}-${log}`} className="text-slate-400 border-l border-white/5 pl-3 py-0.5 hover:bg-white/[0.03] transition-colors leading-relaxed">
                        <span className="text-[9px] text-slate-600 mr-2">{(log.match(/^\d{2}:\d{2}:\d{2}/) || [''])[0]}</span>
                        {log.replace(/^\d{2}:\d{2}:\d{2}/, '')}
                    </div>
                ))}
            </div>
        </div>
    )
}

// --- Page: IPFS ---
function IpfsPage() {
    const [status, setStatus] = useState<any>(null)
    const [cleaning, setCleaning] = useState(false)

    const fetchStatus = () => fetch('/api/ipfs/status').then(r => r.json()).then(setStatus)

    useEffect(() => {
        fetchStatus()
    }, [])

    const startCleanup = async () => {
        setCleaning(true)
        await fetch('/api/ipfs/cleanup', { method: 'POST' })
    }

    return (
        <div className="max-w-4xl space-y-6">
            <div className="glass rounded-2xl p-8">
                <div className="flex justify-between items-center mb-8">
                    <div>
                        <h2 className="text-2xl font-bold text-white tracking-tight mb-2">IPFS Asset Management</h2>
                        <p className="text-muted-foreground text-sm">Prune redundant image data from Pinata to save pinning slots.</p>
                    </div>
                    <div className="p-3 rounded-full bg-indigo-500/10 text-indigo-400">
                        <Globe size={32} />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-8">
                    <div className="bg-white/5 p-4 rounded-xl">
                         <div className="text-[10px] uppercase font-bold text-slate-500 mb-1">Active Pinned Pairs</div>
                         <div className="text-xl font-bold">{status?.activeTokens ?? 0}</div>
                    </div>
                    <div className="bg-white/5 p-4 rounded-xl">
                         <div className="text-[10px] uppercase font-bold text-amber-500 mb-1">Dead (Cleanable)</div>
                         <div className="text-xl font-bold">{status?.deadPinnedTokens ?? 0}</div>
                    </div>
                </div>

                <button 
                  type="button"
                  onClick={startCleanup}
                  disabled={cleaning || (status?.deadPinnedTokens === 0)}
                  className="w-full py-4 glass bg-primary/20 hover:bg-primary/30 text-primary-foreground font-bold rounded-xl transition-all border-primary/40 disabled:opacity-30 flex items-center justify-center gap-2"
                >
                    <Trash2 size={18} />
                    {cleaning ? 'CLEANING AGENT ACTIVE...' : 'PURGE DEAD ASSETS'}
                </button>
            </div>
        </div>
    )
}

// --- Page: AI Configuration ---
function ConfigPage() {
    const [config, setConfig] = useState<any>(null)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        fetch('/api/config').then(r => r.json()).then(setConfig)
    }, [])

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        await fetch('/api/config', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config)
        })
        setSaving(false)
    }

    if (!config) return null

    return (
        <form onSubmit={save} className="max-w-4xl space-y-6 pb-12">
            <div className="glass rounded-2xl p-6 space-y-6">
                <h3 className="text-lg font-bold border-b border-white/5 pb-4 mb-4">Deployment Model</h3>
                <div className="grid grid-cols-2 gap-6">
                    <div className="space-y-2">
                        <label htmlFor="minEthReserve" className="text-[10px] uppercase font-bold text-slate-500">Min ETH Reserve</label>
                        <input id="minEthReserve" type="number" step="0.01" value={config.deployment.minEthReserve} onChange={e => setConfig({...config, deployment: {...config.deployment, minEthReserve: parseFloat(e.target.value)}})} className="w-full glass bg-white/5 px-4 py-2 rounded-lg" />
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="defaultMarketCapEth" className="text-[10px] uppercase font-bold text-slate-500">Default Mcap (ETH)</label>
                        <input id="defaultMarketCapEth" type="number" step="0.1" value={config.deployment.defaultMarketCapEth} onChange={e => setConfig({...config, deployment: {...config.deployment, defaultMarketCapEth: parseFloat(e.target.value)}})} className="w-full glass bg-white/5 px-4 py-2 rounded-lg" />
                    </div>
                </div>
            </div>



            <div className="pt-6 border-t border-white/5">
                <button 
                  type="submit" 
                  disabled={saving}
                  className="w-full py-4 bg-primary hover:bg-primary/90 text-white font-black rounded-xl shadow-[0_0_30px_-15px_rgba(139,92,246,0.5)] transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 uppercase tracking-widest text-sm"
                >
                    <Shield size={18} />
                    {saving ? 'COMMITTING SYSTEM CHANGES...' : 'SAVE CONFIGURATION'}
                </button>
            </div>
        </form>
    )
}

// --- Main App ---
function App() {
    const [page, setPage] = useState<Page>('Overview')
    const { state, status } = useSystemState()

    return (
        <div className="flex h-screen bg-[#0a0a0f] text-slate-300 font-sans selection:bg-primary/30">
            <Sidebar activePage={page} setPage={setPage} />
            
            <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
                <div className="absolute top-0 left-0 w-full h-[600px] bg-indigo-500/5 blur-[150px] -z-10 animate-pulse pointer-events-none"></div>
                
                <header className="h-16 border-b border-white/5 flex items-center justify-between px-8 bg-white/[0.01] backdrop-blur-md sticky top-0 z-10">
                    <div className="text-sm font-medium text-slate-400 capitalize">
                        Cluster / <span className="text-white font-bold">{page}</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 px-3 py-1 bg-white/5 rounded-full border border-white/5">
                            <div className={cn("w-1.5 h-1.5 rounded-full", status === 'open' ? 'bg-emerald-500' : 'bg-red-500')}></div>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{status} stream</span>
                        </div>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto p-8 relative">
                    {state ? (
                        <>
                            {page === 'Overview' && <Overview state={state} />}
                            {page === 'Rewards' && <RewardsPage />}
                            {page === 'Whales' && <WhalesPage state={state} />}
                            {page === 'Tokens' && <TokensPage />}
                            {page === 'Screener' && <Screener state={state} />}
                            {page === 'Logs' && <LogsPage />}
                            {page === 'AI Config' && <ConfigPage />}
                            {page === 'IPFS' && <IpfsPage />}
                            {page === 'Control' && <Control state={state} />}
                        </>
                    ) : (
                        <div className="p-12 animate-pulse text-muted-foreground">Synchronizing with cluster state...</div>
                    )}
                </div>
            </main>
        </div>
    )
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')
const root = createRoot(rootElement)
root.render(<App />)
