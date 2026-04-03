import { lessons } from '../../lessons.js'
import { operatorDecisions } from '../../operator-decisions.js'
import { loadRuntimeHealthSnapshot } from '../../runtime-health.js'
import { state } from '../../state.js'

export interface ControlPlaneEvent {
  id: string
  kind: 'source' | 'token' | 'lesson' | 'decision'
  title: string
  detail: string
  timestamp: number
}

function clip(text: string, max = 120): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}...`
}

export async function buildEventFeed(limit = 8): Promise<ControlPlaneEvent[]> {
  const [recentLessons, recentTokens, runtimeHealth, recentDecisions] = await Promise.all([
    lessons.getRecent(3),
    state.listTokens(),
    loadRuntimeHealthSnapshot(),
    operatorDecisions.getRecent(3),
  ])

  const lessonEvents: ControlPlaneEvent[] = recentLessons.map((lesson) => ({
    id: `lesson:${lesson.id}`,
    kind: 'lesson',
    title: `Lesson ${lesson.outcome}`,
    detail: clip(lesson.content),
    timestamp: lesson.createdAt,
  }))

  const decisionEvents: ControlPlaneEvent[] = recentDecisions.map((decision) => ({
    id: decision.id,
    kind: 'decision',
    title: `${decision.decision} ${decision.symbol}`,
    detail: clip(decision.summary),
    timestamp: decision.createdAt,
  }))

  const tokenEvents: ControlPlaneEvent[] = recentTokens
    .slice()
    .sort((a, b) => b.deployedAt - a.deployedAt)
    .slice(0, 3)
    .map((token) => ({
      id: `token:${token.address}`,
      kind: 'token',
      title: `${token.symbol} ${token.status}`,
      detail: `${token.triggerSignal} via ${token.trackedWalletLabel}`,
      timestamp: token.deployedAt,
    }))

  const sourceEvents: ControlPlaneEvent[] = Object.values(runtimeHealth.sources ?? {})
    .filter((entry) => entry.status === 'degraded' || entry.status === 'cooldown')
    .slice(0, 3)
    .map((entry) => ({
      id: `source:${entry.source}:${entry.status}`,
      kind: 'source',
      title: `${entry.source} ${entry.status}`,
      detail: entry.lastError ?? 'no details',
      timestamp: entry.lastAttemptAt ?? 0,
    }))

  return [...sourceEvents, ...tokenEvents, ...lessonEvents, ...decisionEvents]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, limit)
}
