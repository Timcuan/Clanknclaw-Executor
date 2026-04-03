# Plan A: Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix data integrity, agent quality, config/wallet, and critical bugs across the core system.

**Architecture:** Three independent concern groups — (1) State/Lessons persistence layer gets write mutexes and archival; (2) Agent layer gets ToolCallTracker, LLM timeout, and threshold enforcement; (3) Critical bugs fixed in secrets, config, single-flight, contract-analyzer, merge, and wallet.

**Tech Stack:** TypeScript, Bun runtime, vitest (tests run via `bun run test`), zod v4, viem

---

## File Map

| File | Role |
|------|------|
| `src/state.ts` | Add write mutex + `isDeployedRecently()` |
| `src/lessons.ts` | Add `archiveOldLessons()` called at init |
| `src/config/schema.ts` | New thresholds, `minSwaps1h` field, model defaults |
| `src/prompt.ts` | Updated screener deploy criteria |
| `src/agent.ts` | `ToolCallTracker`, LLM timeout, exponential backoff |
| `src/tools/deployer.ts` | Simplify `buildRewardRecipients()` |
| `src/control/actions/admin.ts` | Warn when `tokenAdmin ≠ ourWallet` |
| `src/tools/screening.ts` | Call `isDeployedRecently()` in `check_deploy_history` |
| `src/config/secrets.ts` | Mask secrets in Zod errors, format validation |
| `src/config/runtime-overrides.ts` | Path traversal fix, fee min≤max validation |
| `src/single-flight.ts` | Timeout + generic return type |
| `src/contract-analyzer.ts` | Fix `isVerified`, fix regex false-positives |
| `src/discovery/base/merge.ts` | Fix data loss — merge fields properly |
| `src/config.ts` | Fix `saveConfig` race condition |
| `src/intelligence-history.ts` | Atomic writes, 90-day snapshot retention |
| `src/source-alerts.ts` | Cap alert history, sanitize error messages |
| `src/wallet.ts` | Retry on RPC calls, validate addresses |

---

### Task 1: State write mutex

**Files:**
- Modify: `src/state.ts`
- Modify: `src/state.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/state.test.ts`:

```typescript
import { describe, test, expect, beforeEach } from 'vitest'

describe('StateManager write mutex', () => {
  test('concurrent addToken calls do not lose data', async () => {
    const mgr = new StateManager('data/state-test.json')
    // Write two tokens concurrently
    await Promise.all([
      mgr.addToken({ address: '0xaaa' as any, name: 'A', symbol: 'A', chainId: 8453, deployedAt: new Date().toISOString(), txHash: '0x1' as any, tokenAdmin: '0x0' as any, trackedWalletLabel: 'test', sourceChain: 'solana', sourceTokenAddress: '0x0', sourceTokenSymbol: 'A', triggerSignal: 'test', status: 'active', totalFeesClaimedETH: 0, snapshotHistory: [] }),
      mgr.addToken({ address: '0xbbb' as any, name: 'B', symbol: 'B', chainId: 8453, deployedAt: new Date().toISOString(), txHash: '0x2' as any, tokenAdmin: '0x0' as any, trackedWalletLabel: 'test', sourceChain: 'solana', sourceTokenAddress: '0x0', sourceTokenSymbol: 'B', triggerSignal: 'test', status: 'active', totalFeesClaimedETH: 0, snapshotHistory: [] }),
    ])
    const tokens = mgr.listTokens()
    expect(tokens).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/state.test.ts
```
Expected: FAIL — concurrent writes may lose one entry (or test reveals the gap).

- [ ] **Step 3: Add write mutex to `StateManager`**

In `src/state.ts`, add before the class methods:

```typescript
private writeQueue: Promise<void> = Promise.resolve()

private async withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  let resolve!: () => void
  const next = new Promise<void>((r) => { resolve = r })
  const current = this.writeQueue.then(fn).finally(resolve)
  this.writeQueue = next
  return current
}
```

Wrap `addToken` and `updateToken`:

```typescript
async addToken(token: DeployedToken): Promise<void> {
  return this.withWriteLock(async () => {
    // existing addToken body here
  })
}

async updateToken(address: Address, patch: Partial<DeployedToken>): Promise<void> {
  return this.withWriteLock(async () => {
    // existing updateToken body here
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/state.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/state.ts src/state.test.ts
git commit -m "feat(state): add write mutex to prevent concurrent write data loss"
```

---

### Task 2: Cross-chain duplicate detection

**Files:**
- Modify: `src/state.ts`
- Modify: `src/state.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/state.test.ts`:

```typescript
describe('StateManager.isDeployedRecently', () => {
  test('returns blocked when same symbol deployed within window', () => {
    const mgr = new StateManager('data/state-test.json')
    // Pre-populate with a token deployed 3 days ago
    const deployedAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    mgr['tokens'] = [{ address: '0xaaa' as any, symbol: 'PEPE', sourceChain: 'solana', deployedAt, status: 'active', name: 'Pepe', chainId: 8453, txHash: '0x1' as any, tokenAdmin: '0x0' as any, trackedWalletLabel: '', sourceTokenAddress: '', sourceTokenSymbol: 'PEPE', triggerSignal: '', totalFeesClaimedETH: 0, snapshotHistory: [] }]

    const result = mgr.isDeployedRecently('PEPE', 7)
    expect(result.blocked).toBe(true)
    expect(result.reason).toContain('3')
    expect(result.unblocksAt).toBeDefined()
  })

  test('returns not blocked when outside window', () => {
    const mgr = new StateManager('data/state-test.json')
    const deployedAt = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()
    mgr['tokens'] = [{ address: '0xaaa' as any, symbol: 'PEPE', sourceChain: 'solana', deployedAt, status: 'active', name: 'Pepe', chainId: 8453, txHash: '0x1' as any, tokenAdmin: '0x0' as any, trackedWalletLabel: '', sourceTokenAddress: '', sourceTokenSymbol: 'PEPE', triggerSignal: '', totalFeesClaimedETH: 0, snapshotHistory: [] }]

    const result = mgr.isDeployedRecently('PEPE', 7)
    expect(result.blocked).toBe(false)
  })

  test('is case-insensitive', () => {
    const mgr = new StateManager('data/state-test.json')
    const deployedAt = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
    mgr['tokens'] = [{ address: '0xaaa' as any, symbol: 'pepe', sourceChain: 'bsc', deployedAt, status: 'active', name: 'Pepe', chainId: 8453, txHash: '0x1' as any, tokenAdmin: '0x0' as any, trackedWalletLabel: '', sourceTokenAddress: '', sourceTokenSymbol: 'pepe', triggerSignal: '', totalFeesClaimedETH: 0, snapshotHistory: [] }]

    const result = mgr.isDeployedRecently('PEPE', 7)
    expect(result.blocked).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/state.test.ts
```
Expected: FAIL — `isDeployedRecently` does not exist yet.

- [ ] **Step 3: Implement `isDeployedRecently`**

Add to `StateManager` class in `src/state.ts`:

```typescript
isDeployedRecently(symbol: string, windowDays = 7): { blocked: boolean; reason?: string; unblocksAt?: string } {
  const windowMs = windowDays * 24 * 60 * 60 * 1000
  const now = Date.now()
  const lowerSymbol = symbol.toLowerCase()

  for (const token of this.tokens) {
    if (token.symbol.toLowerCase() !== lowerSymbol) continue
    const deployedMs = new Date(token.deployedAt).getTime()
    const ageMs = now - deployedMs
    if (ageMs < windowMs) {
      const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000))
      const unblocksAt = new Date(deployedMs + windowMs).toISOString()
      return {
        blocked: true,
        reason: `$${symbol} deployed ${ageDays} day(s) ago from ${token.sourceChain} — within ${windowDays}-day window`,
        unblocksAt,
      }
    }
  }
  return { blocked: false }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/state.test.ts
```
Expected: PASS

- [ ] **Step 5: Wire into `check_deploy_history` tool handler**

In `src/tools/screening.ts`, find the `check_deploy_history` handler and replace with:

```typescript
export async function checkDeployHistory(args: Record<string, unknown>) {
  const symbol = getStringArg(args, 'symbol') ?? getStringArg(args, 'sourceSymbol') ?? ''
  const state = getStateManager()
  const recentCheck = state.isDeployedRecently(symbol, 7)
  const history = state.listTokens().filter(
    (t) => t.symbol.toLowerCase() === symbol.toLowerCase() || t.sourceTokenSymbol?.toLowerCase() === symbol.toLowerCase()
  )
  return {
    blocked: recentCheck.blocked,
    reason: recentCheck.reason,
    unblocksAt: recentCheck.unblocksAt,
    history: history.map((t) => ({
      address: t.address,
      sourceChain: t.sourceChain,
      deployedAt: t.deployedAt,
      status: t.status,
      totalFeesClaimedETH: t.totalFeesClaimedETH,
    })),
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/state.ts src/state.test.ts src/tools/screening.ts
git commit -m "feat(state): add cross-chain duplicate detection with 7-day window"
```

---

### Task 3: Lesson archival

**Files:**
- Modify: `src/lessons.ts`
- Modify: `src/lessons.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/lessons.test.ts`:

```typescript
describe('LessonsManager.archiveOldLessons', () => {
  test('moves unpinned lessons older than 30 days to archive', async () => {
    const mgr = new LessonsManager('data/lessons-test.json', 'data/lessons-archive-test.json')
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString()
    const recent = new Date().toISOString()
    mgr['lessons'] = [
      { id: '1', content: 'old unpinned', pinned: false, createdAt: old, role: 'SCREENER', outcome: 'dead', confidence: 0.5 },
      { id: '2', content: 'old pinned', pinned: true, createdAt: old, role: 'SCREENER', outcome: 'dead', confidence: 0.9 },
      { id: '3', content: 'recent unpinned', pinned: false, createdAt: recent, role: 'SCREENER', outcome: 'pending', confidence: 0.5 },
    ]
    await mgr.archiveOldLessons()
    const remaining = mgr['lessons']
    expect(remaining).toHaveLength(2) // pinned old + recent unpinned
    expect(remaining.find((l) => l.id === '1')).toBeUndefined() // old unpinned archived
    expect(remaining.find((l) => l.id === '2')).toBeDefined() // pinned kept
    expect(remaining.find((l) => l.id === '3')).toBeDefined() // recent kept
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/lessons.test.ts
```
Expected: FAIL — `archiveOldLessons` does not exist.

- [ ] **Step 3: Implement `archiveOldLessons`**

In `src/lessons.ts`, add the archive file path as a constructor param (with default) and add the method:

```typescript
// In constructor, add optional second param:
constructor(
  private readonly filePath = 'data/lessons.json',
  private readonly archivePath = 'data/lessons-archive.json'
) {
  this.load()
  this.archiveOldLessons().catch(() => {}) // fire-and-forget at init
}

async archiveOldLessons(): Promise<void> {
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000
  const now = Date.now()
  const toArchive = this.lessons.filter(
    (l) => !l.pinned && now - new Date(l.createdAt).getTime() > THIRTY_DAYS_MS
  )
  if (toArchive.length === 0) return

  this.lessons = this.lessons.filter((l) => !toArchive.includes(l))

  // Load existing archive, append, save
  let archive: typeof this.lessons = []
  try {
    const raw = await Bun.file(this.archivePath).text()
    archive = JSON.parse(raw)
  } catch {
    // archive doesn't exist yet
  }
  archive.push(...toArchive)
  await Bun.write(this.archivePath, JSON.stringify(archive, null, 2))
  await this.save()
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/lessons.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lessons.ts src/lessons.test.ts
git commit -m "feat(lessons): archive unpinned lessons older than 30 days on startup"
```

---

### Task 4: Config schema — thresholds and model defaults

**Files:**
- Modify: `src/config/schema.ts`
- Modify: `src/config.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/config.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { ScreeningConfigSchema, LlmConfigSchema } from './config/schema.js'

describe('ScreeningConfigSchema defaults', () => {
  test('minVolume1h defaults to 5000', () => {
    const c = ScreeningConfigSchema.parse({})
    expect(c.minVolume1h).toBe(5000)
  })
  test('minSwaps1h defaults to 15', () => {
    const c = ScreeningConfigSchema.parse({})
    expect(c.minSwaps1h).toBe(15)
  })
  test('minHolderCount defaults to 50', () => {
    const c = ScreeningConfigSchema.parse({})
    expect(c.minHolderCount).toBe(50)
  })
})

describe('LlmConfigSchema defaults', () => {
  test('screenerModel defaults to gemini-flash-2.0', () => {
    const c = LlmConfigSchema.parse({})
    expect(c.screenerModel).toBe('google/gemini-flash-2.0-001')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/config.test.ts
```
Expected: FAIL — defaults are wrong.

- [ ] **Step 3: Update `src/config/schema.ts`**

```typescript
export const ScreeningConfigSchema = z.object({
  minVolume1h: z.number().default(5000),       // was 1000
  minSwaps1h: z.number().default(15),           // NEW field
  minHolderCount: z.number().default(50),       // was 100
  minTwitterEngagement: z.number().default(200),
  chains: z.array(z.enum(["solana", "bsc"])).default(["solana", "bsc"]),
})

export const LlmConfigSchema = z.object({
  screenerModel: z.string().default("google/gemini-flash-2.0-001"),
  analysisModel: z.string().default("google/gemini-flash-2.0-001"),
  deployModel: z.string().default("google/gemini-flash-2.0-001"),
  managerModel: z.string().default("google/gemini-flash-2.0-001"),
  lessonsModel: z.string().default("google/gemini-flash-2.0-001"),
  temperature: z.number().min(0).max(1).default(0.2),
  screenerMaxTokens: z.number().int().positive().default(1500),
  analysisMaxTokens: z.number().int().positive().default(800),
  deployMaxTokens: z.number().int().positive().default(1500),
  managerMaxTokens: z.number().int().positive().default(800),
  lessonsMaxTokens: z.number().int().positive().default(500),
})
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/config.test.ts
```
Expected: PASS

- [ ] **Step 5: Update screener prompt in `src/prompt.ts`**

Find the deploy criteria line in the SCREENER prompt and replace:

```typescript
// BEFORE (approximate):
// "Deploy if: volume1h >= $1,500 OR swaps1h >= 6"

// AFTER — find and replace the criteria block with:
`Deploy criteria (ALL must be met — AND, not OR):
- volume1h ≥ $5,000
- swaps1h ≥ 15
- holderCount ≥ 50

Exception: twitter signal OR bankrbot/xTag → immediate regardless of volume/swaps thresholds.`
```

- [ ] **Step 6: Commit**

```bash
git add src/config/schema.ts src/config.test.ts src/prompt.ts
git commit -m "feat(config): raise deploy thresholds — vol 5k AND swaps 15 AND holders 50; switch to gemini-flash-2.0"
```

---

### Task 5: Agent — ToolCallTracker

**Files:**
- Modify: `src/agent.ts`
- Modify: `src/agent.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/agent.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'

// ToolCallTracker is not exported — test via integration or expose for test
// Add this to agent.ts temporarily as a named export for testing:
// export { ToolCallTracker } (remove after tests pass, or keep for testability)

describe('ToolCallTracker', () => {
  test('allows tool calls within per-tool limit', () => {
    const tracker = new ToolCallTracker()
    tracker.record('search_twitter')
    tracker.record('search_twitter')
    const result = tracker.check('search_twitter', 'SCREENER')
    expect(result.allowed).toBe(true)
  })

  test('blocks tool calls over per-tool limit', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 3; i++) tracker.record('search_twitter')
    const result = tracker.check('search_twitter', 'SCREENER')
    expect(result.allowed).toBe(false)
    expect(result.message).toContain('search_twitter')
  })

  test('blocks when total budget exceeded', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 15; i++) tracker.record(`get_token_data`) // MANAGER budget = 15
    const result = tracker.check('some_tool', 'MANAGER')
    expect(result.allowed).toBe(false)
    expect(result.message).toContain('budget')
  })

  test('does not block unknown tools on per-tool limit', () => {
    const tracker = new ToolCallTracker()
    for (let i = 0; i < 100; i++) tracker.record('get_wallet_balance')
    // No per-tool limit for get_wallet_balance, but total budget may kick in
    const result = tracker.check('get_wallet_balance', 'GENERAL') // GENERAL budget = 25
    expect(result.allowed).toBe(false) // total budget hit
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/agent.test.ts
```
Expected: FAIL — `ToolCallTracker` does not exist.

- [ ] **Step 3: Add `ToolCallTracker` to `src/agent.ts`**

Add before the `runAgent` function:

```typescript
export class ToolCallTracker {
  private counts = new Map<string, number>()
  private total = 0

  private readonly perToolLimits: Record<string, number> = {
    search_twitter: 3,
    fetch_trending_tokens: 3,
    get_token_data: 5,
    get_copycat_candidates: 2,
    get_base_flow: 2,
  }

  private readonly totalBudgets: Record<string, number> = {
    SCREENER: 20,
    MANAGER: 15,
    GENERAL: 25,
  }

  check(toolName: string, role: string): { allowed: boolean; message?: string } {
    const count = this.counts.get(toolName) ?? 0
    const limit = this.perToolLimits[toolName]
    if (limit !== undefined && count >= limit) {
      return { allowed: false, message: `Tool ${toolName} limit reached for this run (${count}/${limit})` }
    }
    const budget = this.totalBudgets[role] ?? 25
    if (this.total >= budget) {
      return { allowed: false, message: `Total tool call budget reached for this run (${this.total}/${budget})` }
    }
    return { allowed: true }
  }

  record(toolName: string): void {
    this.counts.set(toolName, (this.counts.get(toolName) ?? 0) + 1)
    this.total++
  }
}
```

Wire tracker into the agent loop — in `runAgent`, instantiate tracker and check before each tool call:

```typescript
const tracker = new ToolCallTracker()

// Inside the tool execution block, before calling executeTool:
const rateCheck = tracker.check(toolCall.function.name, role)
if (!rateCheck.allowed) {
  toolResults.push({ tool_call_id: toolCall.id, content: JSON.stringify({ error: 'rate_limit', message: rateCheck.message }) })
  continue
}
tracker.record(toolCall.function.name)
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/agent.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/agent.ts src/agent.test.ts
git commit -m "feat(agent): add ToolCallTracker — per-tool limits and total budget per run"
```

---

### Task 6: Agent — LLM timeout and exponential backoff

**Files:**
- Modify: `src/agent.ts`

- [ ] **Step 1: Add AbortSignal timeout to LLM call**

In `src/agent.ts`, find the `client.chat.completions.create()` call and add:

```typescript
const completion = await client.chat.completions.create(
  {
    model,
    messages,
    tools,
    tool_choice: 'auto',
    max_tokens: maxTokens,
    temperature,
  },
  { signal: AbortSignal.timeout(120_000) } // 2-minute hard timeout
)
```

- [ ] **Step 2: Replace flat backoff with exponential**

Find the retry delay logic (currently `2000 * (i + 1)`) and replace with:

```typescript
const delayMs = Math.min(1000 * 2 ** attempt, 30_000) // 1s, 2s, 4s... capped at 30s
await new Promise((r) => setTimeout(r, delayMs))
```

- [ ] **Step 3: Update fallback model to Gemini Flash 2.0**

Find the hardcoded fallback model string and update:

```typescript
// BEFORE:
const FALLBACK_MODEL = 'google/gemini-2.0-flash'

// AFTER:
const FALLBACK_MODEL = 'google/gemini-flash-2.0-001'
```

- [ ] **Step 4: Run tests to verify no regressions**

```bash
bun run test src/agent.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/agent.ts
git commit -m "fix(agent): add 2min LLM timeout, exponential backoff, update fallback to gemini-flash-2.0"
```

---

### Task 7: Deployer — simplify reward recipients

**Files:**
- Modify: `src/tools/deployer.ts`
- Modify: `src/tools/deployer.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/tools/deployer.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'

describe('buildRewardRecipients', () => {
  const ourWallet = '0x1111111111111111111111111111111111111111' as any
  const otherWallet = '0x2222222222222222222222222222222222222222' as any

  test('returns single entry when feeRecipient equals ourWallet', () => {
    const result = buildRewardRecipients(ourWallet, ourWallet)
    expect(result).toHaveLength(1)
    expect(result[0].admin).toBe(ourWallet)
    expect(result[0].recipient).toBe(ourWallet)
    expect(result[0].bps).toBe(10000)
    expect(result[0].token).toBe('Both')
  })

  test('returns single entry when feeRecipient differs — no 1bps split', () => {
    const result = buildRewardRecipients(ourWallet, otherWallet)
    expect(result).toHaveLength(1)
    expect(result[0].admin).toBe(ourWallet)
    expect(result[0].recipient).toBe(otherWallet)
    expect(result[0].bps).toBe(10000)
  })
})
```

Note: `buildRewardRecipients` is currently private. Export it or move to a testable form.

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/tools/deployer.test.ts
```
Expected: FAIL — current implementation returns 2 entries when recipient differs.

- [ ] **Step 3: Replace `buildRewardRecipients` in `src/tools/deployer.ts`**

```typescript
export function buildRewardRecipients(ourWallet: Address, feeRecipient: Address): RewardRecipient[] {
  return [
    {
      admin: ourWallet,       // always us — retain right to update recipient
      recipient: feeRecipient, // where fees go — defaults to ourWallet
      bps: 10000,
      token: 'Both',
    },
  ]
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/tools/deployer.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/deployer.ts src/tools/deployer.test.ts
git commit -m "fix(deployer): simplify reward recipients to single entry — remove confusing 1bps split"
```

---

### Task 8: Admin — tokenAdmin warning

**Files:**
- Modify: `src/control/actions/admin.ts`

- [ ] **Step 1: Add warning to `setWalletConfigAction`**

In `src/control/actions/admin.ts`, after validating and setting `tokenAdmin`:

```typescript
if (typeof tokenAdmin === 'string' && tokenAdmin.length > 0) {
  if (!isValidAddress(tokenAdmin)) throw new Error(`Invalid tokenAdmin address: ${tokenAdmin}`)
  nextOverrides['tokenAdmin'] = tokenAdmin
  hasUpdate = true

  // Warn if tokenAdmin is not our canonical wallet
  const canonicalWallet = getCanonicalOurWallet()
  if (tokenAdmin.toLowerCase() !== canonicalWallet.toLowerCase()) {
    log.warn(
      { tokenAdmin, canonicalWallet },
      'tokenAdmin set to a different address — future tokens deployed with this admin will not support metadata updates from our wallet'
    )
  }
}
```

- [ ] **Step 2: Run tests**

```bash
bun run test src/control/actions/admin.test.ts
```
Expected: PASS (existing tests must not break)

- [ ] **Step 3: Commit**

```bash
git add src/control/actions/admin.ts
git commit -m "fix(admin): warn when tokenAdmin is set to non-canonical wallet"
```

---

### Task 9: Secrets — mask in errors, format validation

**Files:**
- Modify: `src/config/secrets.ts`
- Modify: `src/config/secrets.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/config/secrets.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { loadSecrets } from './secrets.js'

describe('loadSecrets', () => {
  test('throws without leaking secret values in error message', () => {
    const badEnv = { PRIVATE_KEY: 'not-a-valid-key', OPENROUTER_API_KEY: 'sk-secret-value' }
    expect(() => loadSecrets(badEnv)).toThrow()
    try {
      loadSecrets(badEnv)
    } catch (e: any) {
      expect(e.message).not.toContain('sk-secret-value')
      expect(e.message).not.toContain('not-a-valid-key')
    }
  })

  test('validates private key format', () => {
    const env = { PRIVATE_KEY: '0xinvalid', OPENROUTER_API_KEY: 'key' }
    expect(() => loadSecrets(env)).toThrow(/private key/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/config/secrets.test.ts
```
Expected: FAIL — errors currently expose values.

- [ ] **Step 3: Update `src/config/secrets.ts`**

```typescript
import { z } from 'zod'

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/

export const SecretsSchema = z.object({
  PRIVATE_KEY: z.string().min(1).refine((v) => PRIVATE_KEY_RE.test(v), {
    message: 'PRIVATE_KEY must be a 0x-prefixed 32-byte hex string',
  }),
  OPENROUTER_API_KEY: z.string().min(1),
  PINATA_JWT: z.string().min(1).optional(),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  TELEGRAM_CHAT_ID: z.string().min(1).optional(),
  EXECUTOR_RELAY_URL: z.string().url().optional(),
  EXECUTOR_RELAY_ENABLED: z.string().optional(),
  EXECUTOR_RELAY_TIMEOUT_MS: z.string().regex(/^\d+$/, 'must be a positive integer').optional(),
  EXECUTOR_RELAY_KEY: z.string().optional(),
})

export function loadSecrets(env: Record<string, string | undefined> = process.env) {
  const result = SecretsSchema.safeParse(env)
  if (!result.success) {
    // Build error message from field names only — never include values
    const fields = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Environment validation failed: ${fields}`)
  }
  return result.data
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/config/secrets.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/config/secrets.ts src/config/secrets.test.ts
git commit -m "fix(secrets): mask secret values in validation errors, add private key format check"
```

---

### Task 10: Runtime overrides — path traversal + fee validation

**Files:**
- Modify: `src/config/runtime-overrides.ts`
- Modify: `src/config/runtime-overrides.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/config/runtime-overrides.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import path from 'node:path'

describe('runtime-overrides path safety', () => {
  test('rejects rootDir that escapes project root', () => {
    expect(() => loadRuntimeOverridesSync('/../../../etc')).toThrow(/path/)
  })
})

describe('fee validation', () => {
  test('rejects dynamic fee config where min > max', () => {
    expect(() =>
      RuntimeOverridesSchema.parse({ deployment: { fees: { type: 'dynamic', minFeePercent: 8, maxFeePercent: 3 } } })
    ).toThrow(/min.*max|max.*min/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/config/runtime-overrides.test.ts
```
Expected: FAIL

- [ ] **Step 3: Fix path traversal in `src/config/runtime-overrides.ts`**

At the top of `loadRuntimeOverridesSync` and any function that uses `rootDir`:

```typescript
import path from 'node:path'

function assertSafePath(rootDir: string): void {
  const resolved = path.resolve(rootDir)
  const projectRoot = path.resolve(process.cwd())
  if (!resolved.startsWith(projectRoot)) {
    throw new Error(`Unsafe path: rootDir "${rootDir}" resolves outside project root`)
  }
}
```

Call `assertSafePath(rootDir)` at the start of every exported function that accepts `rootDir`.

Add fee cross-validation to `DynamicFeesOverrideSchema`:

```typescript
export const DynamicFeesOverrideSchema = z.object({
  type: z.literal('dynamic'),
  minFeePercent: z.number().min(1).max(10),
  maxFeePercent: z.number().min(1).max(10),
}).refine((d) => d.minFeePercent <= d.maxFeePercent, {
  message: 'minFeePercent must be ≤ maxFeePercent',
})
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/config/runtime-overrides.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/config/runtime-overrides.ts src/config/runtime-overrides.test.ts
git commit -m "fix(config): path traversal guard + fee min<=max validation"
```

---

### Task 11: Single-flight — timeout and generic type

**Files:**
- Modify: `src/single-flight.ts`
- Modify: `src/single-flight.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/single-flight.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { createSingleFlight } from './single-flight.js'

describe('createSingleFlight', () => {
  test('times out if fn hangs', async () => {
    const sf = createSingleFlight({ timeoutMs: 100 })
    const fn = () => new Promise<string>(() => {}) // never resolves
    await expect(sf(fn)).rejects.toThrow(/timeout/i)
  })

  test('resets inFlight after timeout', async () => {
    const sf = createSingleFlight({ timeoutMs: 50 })
    const fn = () => new Promise<string>(() => {})
    await expect(sf(fn)).rejects.toThrow()
    // After timeout, should accept a new call
    let resolved = false
    sf(() => Promise.resolve('ok')).then(() => { resolved = true })
    await new Promise((r) => setTimeout(r, 10))
    expect(resolved).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/single-flight.test.ts
```
Expected: FAIL — no timeout support.

- [ ] **Step 3: Rewrite `src/single-flight.ts`**

```typescript
interface SingleFlightOptions {
  timeoutMs?: number
}

export function createSingleFlight<T = string>(opts: SingleFlightOptions = {}) {
  const { timeoutMs = 60_000 } = opts
  let inFlight = false

  return async function run(fn: () => Promise<T>): Promise<T> {
    if (inFlight) {
      return Promise.reject(new Error('Single flight: already in progress'))
    }
    inFlight = true
    try {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Single flight timeout after ${timeoutMs}ms`)), timeoutMs)
      )
      return await Promise.race([fn(), timeout])
    } finally {
      inFlight = false
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/single-flight.test.ts
```
Expected: PASS

- [ ] **Step 5: Verify existing callers still compile**

```bash
bun run typecheck
```
Expected: no errors (callers use `createSingleFlight()` without args — default timeout applies).

- [ ] **Step 6: Commit**

```bash
git add src/single-flight.ts src/single-flight.test.ts
git commit -m "fix(single-flight): add timeout, fix generic return type, reset flag on timeout"
```

---

### Task 12: Contract analyzer — fix isVerified and regex

**Files:**
- Modify: `src/contract-analyzer.ts`
- Modify: `src/contract-analyzer.test.ts` (create if missing)

- [ ] **Step 1: Write the failing test**

Create `src/contract-analyzer.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { analyzeContract } from './contract-analyzer.js'

describe('analyzeContract', () => {
  test('isVerified is false when sourceCode is null', () => {
    const result = analyzeContract(null)
    expect(result.isVerified).toBe(false)
  })

  test('isVerified is true when sourceCode is non-empty', () => {
    const result = analyzeContract('pragma solidity ^0.8.0; contract T {}')
    expect(result.isVerified).toBe(true)
  })

  test('hasMint is false for comment-only mint mention', () => {
    const source = `
      // TODO: consider adding mint feature later
      contract Token {}
    `
    const result = analyzeContract(source)
    expect(result.hasMint).toBe(false)
  })

  test('hasMint is true when mint function exists', () => {
    const source = `
      contract Token {
        function mint(address to, uint256 amount) external onlyOwner {}
      }
    `
    const result = analyzeContract(source)
    expect(result.hasMint).toBe(true)
  })

  test('hasTax is false for comment mention', () => {
    const source = `// no tax mechanism\ncontract Token {}`
    const result = analyzeContract(source)
    expect(result.hasTax).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/contract-analyzer.test.ts
```
Expected: FAIL — `isVerified` hardcoded true, regex matches comments.

- [ ] **Step 3: Fix `src/contract-analyzer.ts`**

```typescript
export function analyzeContract(sourceCode: string | null): ContractAnalysis {
  const isVerified = typeof sourceCode === 'string' && sourceCode.trim().length > 0

  if (!isVerified) {
    return { isVerified: false, hasMint: false, hasTax: false, hasBlacklist: false, features: [] }
  }

  // Strip single-line and multi-line comments before regex matching
  const stripped = sourceCode
    .replace(/\/\/[^\n]*/g, '')           // remove // comments
    .replace(/\/\*[\s\S]*?\*\//g, '')     // remove /* */ comments

  // Match actual function definitions only
  const hasMint = /\bfunction\s+mint\s*\(/.test(stripped)
  const hasTax = /\b(transferTax|sellTax|buyTax|_tax)\b/.test(stripped)
  const hasBlacklist = /\b(blacklist|blocklist)\s*\[/.test(stripped)

  const features: string[] = []
  if (hasMint) features.push('mint')
  if (hasTax) features.push('tax')
  if (hasBlacklist) features.push('blacklist')

  return { isVerified, hasMint, hasTax, hasBlacklist, features }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/contract-analyzer.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contract-analyzer.ts src/contract-analyzer.test.ts
git commit -m "fix(contract-analyzer): isVerified based on actual source, strip comments before regex"
```

---

### Task 13: Merge — fix data loss

**Files:**
- Modify: `src/discovery/base/merge.ts`
- Modify: `src/discovery/base/merge.test.ts` (create if missing)

- [ ] **Step 1: Write the failing test**

Create `src/discovery/base/merge.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { mergeCandidates } from './merge.js'

describe('mergeCandidates', () => {
  test('keeps holderCount as average, not max', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 100, signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 200, signalTimestamp: 2000, signalScore: 80 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.holderCount).toBe(150) // average
  })

  test('keeps higher signalScore', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 50, signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', holderCount: 60, signalTimestamp: 2000, signalScore: 80 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.signalScore).toBe(80)
  })

  test('unions riskFlags without duplication', () => {
    const a = { chain: 'base', address: '0x1', symbol: 'X', riskFlags: ['thin_holder_base'], signalTimestamp: 1000, signalScore: 50 } as any
    const b = { chain: 'base', address: '0x1', symbol: 'X', riskFlags: ['thin_holder_base', 'single_source_signal'], signalTimestamp: 2000, signalScore: 60 } as any
    const merged = mergeCandidates(a, b)
    expect(merged.riskFlags).toEqual(expect.arrayContaining(['thin_holder_base', 'single_source_signal']))
    expect(merged.riskFlags?.filter((f: string) => f === 'thin_holder_base')).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/discovery/base/merge.test.ts
```
Expected: FAIL — current merge loses data.

- [ ] **Step 3: Fix `src/discovery/base/merge.ts`**

Replace the pick-one logic with explicit field merging:

```typescript
export function mergeCandidates(existing: TrendingToken, incoming: TrendingToken): TrendingToken {
  const newer = (incoming.signalTimestamp ?? 0) > (existing.signalTimestamp ?? 0) ? incoming : existing
  const older = newer === incoming ? existing : incoming

  return {
    ...newer,
    // Scores: take max (best signal wins)
    signalScore: Math.max(existing.signalScore ?? 0, incoming.signalScore ?? 0),
    baseFitScore: Math.max(existing.baseFitScore ?? 0, incoming.baseFitScore ?? 0),
    catalystScore: Math.max(existing.catalystScore ?? 0, incoming.catalystScore ?? 0),
    // holderCount: average (not inflated)
    holderCount: Math.round(((existing.holderCount ?? 0) + (incoming.holderCount ?? 0)) / 2),
    // volume/swaps: take max (peak activity)
    volume1h: Math.max(existing.volume1h ?? 0, incoming.volume1h ?? 0),
    swaps1h: Math.max(existing.swaps1h ?? 0, incoming.swaps1h ?? 0),
    // Arrays: union deduplicated
    riskFlags: Array.from(new Set([...(existing.riskFlags ?? []), ...(incoming.riskFlags ?? [])])),
    themeTags: Array.from(new Set([...(existing.themeTags ?? []), ...(incoming.themeTags ?? [])])),
    originEvidence: Array.from(new Set([...(existing.originEvidence ?? []), ...(incoming.originEvidence ?? [])])),
    // String fields: prefer newer
    signalTier: newer.signalTier ?? older.signalTier,
    deployUrgency: newer.deployUrgency ?? older.deployUrgency,
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/discovery/base/merge.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/discovery/base/merge.ts src/discovery/base/merge.test.ts
git commit -m "fix(merge): proper field merging — average holderCount, union arrays, keep max scores"
```

---

### Task 14: Config — saveConfig race condition

**Files:**
- Modify: `src/config.ts`

- [ ] **Step 1: Add write mutex to `src/config.ts`**

Add before the exported functions:

```typescript
let saveQueue: Promise<void> = Promise.resolve()

export async function saveConfig(section: string, data: unknown): Promise<void> {
  saveQueue = saveQueue.then(async () => {
    _config = null // invalidate cache
    const current = await loadConfig()
    const next = { ...current, [section]: data }
    UserConfigSchema.parse(next) // validate before write
    const filePath = path.join(process.cwd(), 'config', 'user-config.json')
    const tmp = `${filePath}.tmp`
    await Bun.write(tmp, JSON.stringify(next, null, 2))
    await fs.rename(tmp, filePath)
    _config = null // invalidate after write
  })
  return saveQueue
}
```

- [ ] **Step 2: Run all config tests**

```bash
bun run test src/config.test.ts
```
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/config.ts
git commit -m "fix(config): serialize saveConfig calls to prevent race condition"
```

---

### Task 15: Intelligence history — atomic writes + retention

**Files:**
- Modify: `src/intelligence-history.ts`
- Modify: `src/intelligence-history.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/intelligence-history.test.ts`:

```typescript
describe('snapshot retention', () => {
  test('prunes snapshots beyond 90 days', async () => {
    const hist = new IntelligenceHistory('data/intel-test.json')
    // Inject 95 old snapshots
    hist['snapshots'] = Array.from({ length: 95 }, (_, i) => ({
      dayKey: `2024-01-${String(i + 1).padStart(2, '0')}`,
      snapshot: {} as any,
    }))
    await hist.pruneOldSnapshots()
    expect(hist['snapshots']).toHaveLength(90)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/intelligence-history.test.ts
```
Expected: FAIL — `pruneOldSnapshots` does not exist.

- [ ] **Step 3: Update `src/intelligence-history.ts`**

Replace direct `writeFileSync` with atomic write-then-rename:

```typescript
private async save(): Promise<void> {
  const filePath = this.filePath
  const tmp = `${filePath}.tmp`
  await Bun.write(tmp, JSON.stringify(this.snapshots, null, 2))
  await fs.promises.rename(tmp, filePath)
}

async pruneOldSnapshots(): Promise<void> {
  const MAX_SNAPSHOTS = 90
  if (this.snapshots.length > MAX_SNAPSHOTS) {
    this.snapshots = this.snapshots.slice(-MAX_SNAPSHOTS)
    await this.save()
  }
}
```

Call `pruneOldSnapshots()` after appending in `recordSnapshotIfNeeded()`.

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/intelligence-history.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/intelligence-history.ts src/intelligence-history.test.ts
git commit -m "fix(intelligence-history): atomic writes + prune snapshots beyond 90 days"
```

---

### Task 16: Source alerts — bound memory + sanitize messages

**Files:**
- Modify: `src/source-alerts.ts`

- [ ] **Step 1: Cap `lastAlertKeys` at 100 entries**

In `src/source-alerts.ts`, in the method that adds to `lastAlertKeys`:

```typescript
private markAlertSent(key: string): void {
  this.lastAlertKeys.set(key, Date.now())
  // Prune oldest entries beyond cap
  if (this.lastAlertKeys.size > 100) {
    const oldest = [...this.lastAlertKeys.entries()].sort((a, b) => a[1] - b[1])[0]
    if (oldest) this.lastAlertKeys.delete(oldest[0])
  }
}
```

- [ ] **Step 2: Sanitize error messages before Telegram**

In `buildMessage()` or wherever the message is constructed:

```typescript
function sanitizeAlertMessage(msg: string): string {
  // Truncate to 200 chars, strip stack traces
  const noStack = msg.replace(/\n\s+at\s+.*/g, '')
  return noStack.length > 200 ? `${noStack.slice(0, 197)}...` : noStack
}
```

Apply to all error fields before including in Telegram message.

- [ ] **Step 3: Run existing tests**

```bash
bun run test src/source-alerts.test.ts
```
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/source-alerts.ts
git commit -m "fix(source-alerts): cap alert history at 100, sanitize error messages before Telegram"
```

---

### Task 17: Wallet — RPC retry and address validation

**Files:**
- Modify: `src/wallet.ts`
- Modify: `src/wallet.test.ts`

- [ ] **Step 1: Add retry to `getEthBalance`**

In `src/wallet.ts`, wrap the balance fetch:

```typescript
export async function getEthBalance(address: Address): Promise<bigint> {
  const client = getPublicClient()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await client.getBalance({ address })
    } catch (err) {
      if (attempt === 2) throw err
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
    }
  }
  throw new Error('unreachable')
}
```

- [ ] **Step 2: Add address validation to `getCanonicalOurWallet`**

```typescript
import { isAddress } from 'viem'

export function getCanonicalOurWallet(): Address {
  const wallet = getSignerWallet()
  if (!isAddress(wallet)) throw new Error(`Invalid wallet address: ${wallet}`)
  return wallet
}
```

- [ ] **Step 3: Run existing tests**

```bash
bun run test src/wallet.test.ts
```
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/wallet.ts src/wallet.test.ts
git commit -m "fix(wallet): retry getEthBalance 3x, validate address format in getCanonicalOurWallet"
```

---

### Task 18: Final — run full test suite

- [ ] **Step 1: Run all tests**

```bash
bun run test
```
Expected: All PASS. Fix any regressions before continuing to Plan B.

- [ ] **Step 2: Run typecheck**

```bash
bun run typecheck
```
Expected: No errors.

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "chore: plan-a complete — foundations, thresholds, critical bug fixes"
```
