# Plan B: Screening & Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optimize GMGN screening pipeline — per-chain cooldown, retry, adaptive cache TTL, urgency threshold alignment, and activate unused signals (priceChange1h, buyRatio, volumeVelocity, 6h GMGN, ContractAnalysis).

**Architecture:** Changes flow through three layers: (1) `screening.ts` fetching layer gets per-chain cooldown + retry + adaptive TTL + 6h interval; (2) `candidate-enrichment.ts` scoring layer gets new signal weights and urgency threshold update; (3) `contract-analyzer.ts` + `contract-extractor.ts` get wired into Base token enrichment.

**Tech Stack:** TypeScript, Bun, vitest (`bun run test`), GMGN API, Dexscreener API

**Prerequisite:** Plan A must be complete (contract-analyzer.ts fixes in Task 12 of Plan A).

---

## File Map

| File | Role |
|------|------|
| `src/tools/screening.ts` | Per-chain cooldown, retry, adaptive TTL, 6h interval fetch |
| `src/discovery/crosschain/trending.ts` | `shouldUseFallback()` threshold update |
| `src/discovery/shared/candidate-enrichment.ts` | New scoring weights, urgency logic, remove low-bar path |
| `src/types.ts` | Remove `confidenceDecay`, add `multiInterval` flag |
| `src/narrative-intelligence.ts` | Expose `crowdingRisk` in candidate output |
| `src/contract-extractor.ts` | Called during Base token enrichment |

---

### Task 1: Per-chain GMGN cooldown

**Files:**
- Modify: `src/tools/screening.ts`
- Modify: `src/tools/screening.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/tools/screening.test.ts`:

```typescript
import { describe, test, expect, vi, beforeEach } from 'vitest'

describe('GMGN per-chain cooldown', () => {
  beforeEach(() => {
    // Reset module state between tests
    vi.resetModules()
  })

  test('solana cooldown does not block BSC', async () => {
    const { setGmgnCooldown, isGmgnBlocked } = await import('./screening.js')
    setGmgnCooldown('solana', Date.now() + 60 * 60 * 1000) // block solana for 1hr
    expect(isGmgnBlocked('solana')).toBe(true)
    expect(isGmgnBlocked('bsc')).toBe(false)
  })

  test('cooldown expires correctly', async () => {
    const { setGmgnCooldown, isGmgnBlocked } = await import('./screening.js')
    setGmgnCooldown('solana', Date.now() - 1000) // already expired
    expect(isGmgnBlocked('solana')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/tools/screening.test.ts
```
Expected: FAIL — `setGmgnCooldown` and `isGmgnBlocked` do not exist; cooldown is currently global.

- [ ] **Step 3: Replace global cooldown with per-chain map in `src/tools/screening.ts`**

```typescript
// REMOVE:
// let gmgnBlockedUntil = 0
// let gmgnCooldownLogUntil = 0

// ADD:
const gmgnBlockedUntilByChain = new Map<string, number>()
const gmgnCooldownLogUntilByChain = new Map<string, number>()

export function setGmgnCooldown(chain: string, until: number): void {
  gmgnBlockedUntilByChain.set(chain, until)
}

export function isGmgnBlocked(chain: string): boolean {
  return (gmgnBlockedUntilByChain.get(chain) ?? 0) > Date.now()
}
```

Update `fetchGmgnTrending(chain, interval, opts)` to use per-chain check:

```typescript
// BEFORE:
if (gmgnBlockedUntil > Date.now()) { ... }

// AFTER:
if (isGmgnBlocked(chain)) {
  const until = gmgnBlockedUntilByChain.get(chain) ?? 0
  const now = Date.now()
  if (now > (gmgnCooldownLogUntilByChain.get(chain) ?? 0)) {
    log.warn({ chain, cooldownMinutes: Math.ceil((until - now) / 60000) }, 'GMGN cooldown active for chain')
    gmgnCooldownLogUntilByChain.set(chain, now + 5 * 60 * 1000)
  }
  return []
}
```

Update the 403/429 handler to use `setGmgnCooldown(chain, ...)`.

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/tools/screening.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/screening.ts src/tools/screening.test.ts
git commit -m "feat(screening): per-chain GMGN cooldown — solana block does not affect BSC"
```

---

### Task 2: GMGN retry before fallback

**Files:**
- Modify: `src/tools/screening.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/tools/screening.test.ts`:

```typescript
describe('GMGN retry', () => {
  test('retries once on network error before falling back', async () => {
    let callCount = 0
    const mockFetch = vi.fn().mockImplementation(() => {
      callCount++
      if (callCount === 1) throw new Error('network error')
      return Promise.resolve({ ok: true, json: () => ({ code: 0, data: { rank: [] } }) })
    })
    // Inject mock fetch and call fetchGmgnTrending
    // (implementation detail — adjust based on how fetch is injected)
    expect(callCount).toBe(2) // one failure + one retry
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/tools/screening.test.ts
```
Expected: FAIL — currently no retry.

- [ ] **Step 3: Add 1 retry to GMGN fetch in `src/tools/screening.ts`**

Wrap the GMGN API call with retry logic:

```typescript
async function fetchGmgnWithRetry(url: string, headers: Record<string, string>): Promise<Response> {
  let lastErr: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(8000),
      })
      return res
    } catch (err) {
      lastErr = err
      if (attempt === 0) {
        log.warn({ url, err }, 'GMGN fetch attempt 1 failed, retrying in 500ms')
        await new Promise((r) => setTimeout(r, 500))
      }
    }
  }
  throw lastErr
}
```

Replace the direct `fetch(url, ...)` in `fetchGmgnTrending` with `fetchGmgnWithRetry(url, headers)`.

- [ ] **Step 4: Run full screening tests**

```bash
bun run test src/tools/screening.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/screening.ts
git commit -m "feat(screening): add 1 GMGN retry with 500ms delay before CodeTabs fallback"
```

---

### Task 3: Adaptive cache TTL

**Files:**
- Modify: `src/tools/screening.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/tools/screening.test.ts`:

```typescript
describe('adaptive cache TTL', () => {
  test('pumping token uses 15s TTL', () => {
    const { getCacheTtl } = require('./screening.js')
    const pumpingToken = { priceChange1h: 30, swaps1h: 60 }
    expect(getCacheTtl(pumpingToken)).toBe(15_000)
  })

  test('normal token uses 30s TTL', () => {
    const { getCacheTtl } = require('./screening.js')
    const normalToken = { priceChange1h: 5, swaps1h: 10 }
    expect(getCacheTtl(normalToken)).toBe(30_000)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/tools/screening.test.ts
```
Expected: FAIL — `getCacheTtl` does not exist; TTL is flat 30s.

- [ ] **Step 3: Implement adaptive TTL in `src/tools/screening.ts`**

```typescript
interface CacheEntry<T> {
  data: T
  fetchedAt: number
  ttl: number
}

export function getCacheTtl(token: { priceChange1h?: number; swaps1h?: number }): number {
  const isPumping = (token.priceChange1h ?? 0) > 20 || (token.swaps1h ?? 0) > 50
  return isPumping ? 15_000 : 30_000
}

// Update the source cache to store { data, fetchedAt, ttl }
// When reading cache: check Date.now() - fetchedAt < ttl
// When writing cache after GMGN cooldown: use ttl = 60_000 (stale mode)
```

Replace flat-TTL cache checks with:

```typescript
const cached = sourceCache.get(cacheKey)
if (cached && Date.now() - cached.fetchedAt < cached.ttl) {
  return cached.data
}
```

When writing:
```typescript
const ttl = isGmgnBlocked(chain) ? 60_000 : getCacheTtl(firstToken ?? {})
sourceCache.set(cacheKey, { data: results, fetchedAt: Date.now(), ttl })
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/tools/screening.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/screening.ts
git commit -m "feat(screening): adaptive cache TTL — 15s for pumping tokens, 60s during cooldown"
```

---

### Task 4: GMGN 6h interval parallel fetch

**Files:**
- Modify: `src/tools/screening.ts`
- Modify: `src/tools/screening.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/tools/screening.test.ts`:

```typescript
describe('6h interval fetch', () => {
  test('tokens in both 1h and 6h get multiInterval flag', async () => {
    // Mock fetchGmgnTrending to return same address in both intervals
    const token1h = { chain: 'solana', address: '0xaaa', symbol: 'X', volume1h: 6000, swaps1h: 20, holderCount: 60, marketCap: 50000, priceChange1h: 5 }
    const token6h = { ...token1h }
    // After merge, token should have multiInterval: true
    const merged = mergeMultiIntervalCandidates([token1h], [token6h])
    expect(merged[0].multiInterval).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/tools/screening.test.ts
```
Expected: FAIL — `mergeMultiIntervalCandidates` and `multiInterval` do not exist.

- [ ] **Step 3: Add `multiInterval` to `src/types.ts`**

In the `TrendingToken` interface, add:
```typescript
multiInterval?: boolean   // true if token appeared in both 1h and 6h GMGN trending
```

Also remove `confidenceDecay` field:
```typescript
// REMOVE:
// confidenceDecay?: number
```

- [ ] **Step 4: Implement parallel 6h fetch in `src/tools/screening.ts`**

```typescript
export function mergeMultiIntervalCandidates(
  tokens1h: TrendingToken[],
  tokens6h: TrendingToken[]
): TrendingToken[] {
  const map = new Map<string, TrendingToken>()

  for (const t of tokens1h) {
    map.set(`${t.chain}:${t.address.toLowerCase()}`, t)
  }

  for (const t of tokens6h) {
    const key = `${t.chain}:${t.address.toLowerCase()}`
    const existing = map.get(key)
    if (existing) {
      map.set(key, { ...existing, multiInterval: true })
    }
    // Do not add 6h-only tokens — they are lower priority
  }

  return Array.from(map.values())
}

export async function fetchGmgnTrendingMultiInterval(
  chain: string,
  opts: { minVolume?: number; minHolderCount?: number } = {}
): Promise<TrendingToken[]> {
  const [tokens1h, tokens6h] = await Promise.all([
    fetchGmgnTrending(chain, '1h', opts),
    fetchGmgnTrending(chain, '6h', opts),
  ])
  return mergeMultiIntervalCandidates(tokens1h, tokens6h)
}
```

Update `buildCrossChainTrendingBoard` to call `fetchGmgnTrendingMultiInterval` instead of `fetchGmgnTrending`.

- [ ] **Step 5: Run test to verify it passes**

```bash
bun run test src/tools/screening.test.ts
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/tools/screening.ts src/types.ts
git commit -m "feat(screening): parallel 6h GMGN fetch, multiInterval flag, remove unused confidenceDecay"
```

---

### Task 5: shouldUseFallback threshold alignment

**Files:**
- Modify: `src/discovery/crosschain/trending.ts`
- Modify: `src/discovery/crosschain/trending.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/discovery/crosschain/trending.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { shouldUseFallback } from './trending.js'

describe('shouldUseFallback', () => {
  test('does NOT trigger fallback when volume is high even if swaps are low', () => {
    const tokens = [{ volume1h: 6000, swaps1h: 5 } as any]
    // OLD: OR logic would not trigger fallback (vol >= 5k passes)
    // NEW: AND logic — both must fail to trigger fallback
    expect(shouldUseFallback(tokens)).toBe(false) // vol 6k passes, swaps 5 fails — but AND means no fallback
  })

  test('triggers fallback when BOTH volume AND swaps are weak', () => {
    const tokens = [{ volume1h: 3000, swaps1h: 8 } as any]
    expect(shouldUseFallback(tokens)).toBe(true) // both below threshold
  })

  test('does not trigger fallback when both are strong', () => {
    const tokens = [{ volume1h: 6000, swaps1h: 20 } as any]
    expect(shouldUseFallback(tokens)).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/discovery/crosschain/trending.test.ts
```
Expected: FAIL — current OR logic does not match new AND logic.

- [ ] **Step 3: Update `shouldUseFallback` in `src/discovery/crosschain/trending.ts`**

```typescript
function shouldUseFallback(tokens: TrendingToken[]): boolean {
  if (tokens.length === 0) return true
  const hasStrong = tokens.some(
    (t) => (t.volume1h ?? 0) >= 5000 && (t.swaps1h ?? 0) >= 15  // AND — both must be strong
  )
  return !hasStrong
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/discovery/crosschain/trending.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/discovery/crosschain/trending.ts src/discovery/crosschain/trending.test.ts
git commit -m "fix(trending): shouldUseFallback uses AND logic — both vol AND swaps must be weak"
```

---

### Task 6: Candidate enrichment — urgency threshold + new penalties

**Files:**
- Modify: `src/discovery/shared/candidate-enrichment.ts`
- Modify: `src/discovery/shared/candidate-enrichment.test.ts` (create if missing)

- [ ] **Step 1: Write the failing tests**

Create `src/discovery/shared/candidate-enrichment.test.ts`:

```typescript
import { describe, test, expect } from 'vitest'
import { computeDeployUrgency, computeSignalScore } from './candidate-enrichment.js'

describe('computeDeployUrgency', () => {
  test('low bar path is removed — vol 1500 OR swaps 6 no longer gives review', () => {
    const token = {
      volume1h: 1500, swaps1h: 6, holderCount: 30,
      source: 'gmgn', signalTier: 'medium',
      xSignalSource: undefined, themeTags: [],
    } as any
    const urgency = computeDeployUrgency(token)
    expect(urgency).toBe('skip') // old code returned 'review'
  })

  test('review when vol >= 5000 AND swaps >= 15', () => {
    const token = {
      volume1h: 5500, swaps1h: 16, holderCount: 55,
      source: 'gmgn', signalTier: 'medium',
      xSignalSource: undefined, themeTags: [],
    } as any
    expect(computeDeployUrgency(token)).toBe('review')
  })

  test('immediate when twitter signal present', () => {
    const token = {
      volume1h: 100, swaps1h: 1, holderCount: 5,
      source: 'twitter', signalTier: 'high',
      xSignalSource: undefined, themeTags: [],
    } as any
    expect(computeDeployUrgency(token)).toBe('immediate')
  })
})

describe('computeSignalScore penalties', () => {
  test('penalizes thin holders', () => {
    const withThinHolders = { holderCount: 30, volume1h: 6000, swaps1h: 20, source: 'gmgn' } as any
    const withGoodHolders = { holderCount: 60, volume1h: 6000, swaps1h: 20, source: 'gmgn' } as any
    const scoreThin = computeSignalScore(withThinHolders)
    const scoreGood = computeSignalScore(withGoodHolders)
    expect(scoreGood).toBeGreaterThan(scoreThin + 20) // -25 penalty for thin holders
  })

  test('penalizes single source with low volume', () => {
    const singleLow = { source: 'gmgn', crossSourceCount: 1, volume1h: 3000, swaps1h: 10, holderCount: 60 } as any
    const singleHigh = { source: 'gmgn', crossSourceCount: 1, volume1h: 6000, swaps1h: 20, holderCount: 60 } as any
    const scoreLow = computeSignalScore(singleLow)
    const scoreHigh = computeSignalScore(singleHigh)
    expect(scoreHigh).toBeGreaterThan(scoreLow + 25) // -30 penalty applied to singleLow
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: FAIL — urgency logic and penalties don't match.

- [ ] **Step 3: Update urgency logic in `src/discovery/shared/candidate-enrichment.ts`**

Find the urgency computation block and update:

```typescript
function computeDeployUrgency(token: TrendingToken): DeployUrgency {
  // Immediate signals — override all thresholds
  if (token.source === 'twitter') return 'immediate'
  if (token.xSignalSource === 'bankr' || token.xSignalSource === 'clanker') return 'immediate'
  if (token.themeTags?.includes('bankrbot')) return 'immediate'

  // REMOVE: old low-bar path
  // if ((token.volume1h ?? 0) >= 1500 || (token.swaps1h ?? 0) >= 6) return 'review'

  // New conservative path — ALL conditions must be met
  const vol = token.volume1h ?? 0
  const swaps = token.swaps1h ?? 0
  if (vol >= 5000 && swaps >= 15) return 'review'

  return 'skip'
}
```

- [ ] **Step 4: Add new penalty scores**

In the signal score computation, after existing penalties:

```typescript
// Thin holder base penalty
if ((token.holderCount ?? 0) < 50) score -= 25

// Single source with low volume penalty
if ((token.crossSourceCount ?? 1) === 1 && (token.volume1h ?? 0) < 5000) score -= 30
```

- [ ] **Step 5: Run test to verify it passes**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/discovery/shared/candidate-enrichment.ts src/discovery/shared/candidate-enrichment.test.ts
git commit -m "feat(enrichment): remove low-bar urgency path, add holder/single-source penalties"
```

---

### Task 7: Activate priceChange1h, buyRatio, volumeVelocity in scoring

**Files:**
- Modify: `src/discovery/shared/candidate-enrichment.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/discovery/shared/candidate-enrichment.test.ts`:

```typescript
describe('priceChange1h momentum bonus', () => {
  test('strong pump gets +20', () => {
    const pumping = { priceChange1h: 60, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    const flat = { priceChange1h: 2, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    expect(computeSignalScore(pumping)).toBeGreaterThan(computeSignalScore(flat) + 15)
  })

  test('fading price gets -15', () => {
    const fading = { priceChange1h: -15, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    const flat = { priceChange1h: 2, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    expect(computeSignalScore(fading)).toBeLessThan(computeSignalScore(flat) - 10)
  })
})

describe('buyRatio signal', () => {
  test('high buy pressure gets +15', () => {
    const bullish = { buyRatio: 0.8, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    const neutral = { buyRatio: 0.5, volume1h: 6000, swaps1h: 20, holderCount: 60, source: 'gmgn', crossSourceCount: 2 } as any
    expect(computeSignalScore(bullish)).toBeGreaterThan(computeSignalScore(neutral) + 10)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: FAIL — signals not in scoring.

- [ ] **Step 3: Add signals to scoring in `src/discovery/shared/candidate-enrichment.ts`**

```typescript
// priceChange1h momentum
const priceChange = token.priceChange1h ?? 0
if (priceChange > 50) score += 20
else if (priceChange > 20) score += 10
else if (priceChange < -10) score -= 15

// buyRatio pressure
const buyRatio = token.buyRatio ?? 0.5
if (buyRatio > 0.75) score += 15
else if (buyRatio > 0.60) score += 8
else if (buyRatio < 0.40) {
  score -= 10
  riskFlags.push('sell_pressure')
}

// volumeVelocity acceleration
const velocity = token.volumeVelocity ?? 0
if (velocity > 3.0) score += 20
else if (velocity > 1.5) score += 10
```

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/discovery/shared/candidate-enrichment.ts
git commit -m "feat(enrichment): activate priceChange1h momentum, buyRatio pressure, volumeVelocity signals"
```

---

### Task 8: ContractAnalysis for Base tokens

**Files:**
- Modify: `src/discovery/shared/candidate-enrichment.ts`
- Modify: `src/contract-extractor.ts`

- [ ] **Step 1: Write the failing test**

Add to `src/discovery/shared/candidate-enrichment.test.ts`:

```typescript
describe('ContractAnalysis for Base tokens', () => {
  test('Base token with mint function gets has_mint risk flag', async () => {
    const baseToken = {
      chain: 'base', address: '0x1234', symbol: 'X',
      volume1h: 6000, swaps1h: 20, holderCount: 60,
      source: 'base', crossSourceCount: 1,
    } as any

    // Mock contract extractor to return source with mint
    vi.mock('../../contract-extractor.js', () => ({
      fetchBaseSource: vi.fn().mockResolvedValue('function mint(address to) external {}'),
    }))

    const enriched = await enrichCandidateWithContractAnalysis(baseToken)
    expect(enriched.analysis?.hasMint).toBe(true)
    expect(enriched.riskFlags).toContain('has_mint')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: FAIL — `enrichCandidateWithContractAnalysis` does not exist.

- [ ] **Step 3: Add contract analysis to Base candidate enrichment**

In `src/discovery/shared/candidate-enrichment.ts`:

```typescript
import { fetchBaseSource } from '../../contract-extractor.js'
import { analyzeContract } from '../../contract-analyzer.js'

export async function enrichCandidateWithContractAnalysis(token: TrendingToken): Promise<TrendingToken> {
  if (token.chain !== 'base') return token

  try {
    const sourceCode = await fetchBaseSource(token.address)
    const analysis = analyzeContract(sourceCode)

    const extraRiskFlags: string[] = []
    if (!analysis.isVerified) extraRiskFlags.push('unverified_contract')
    if (analysis.hasMint) extraRiskFlags.push('has_mint')
    if (analysis.hasTax) extraRiskFlags.push('has_tax')
    if (analysis.hasBlacklist) extraRiskFlags.push('has_blacklist')

    return {
      ...token,
      analysis,
      riskFlags: Array.from(new Set([...(token.riskFlags ?? []), ...extraRiskFlags])),
    }
  } catch {
    // Non-blocking — return token without analysis on error
    return token
  }
}
```

Wire into the enrichment pipeline for Base tokens only (non-blocking, fire-and-forget enrichment after primary scoring).

- [ ] **Step 4: Run test to verify it passes**

```bash
bun run test src/discovery/shared/candidate-enrichment.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/discovery/shared/candidate-enrichment.ts src/contract-extractor.ts
git commit -m "feat(enrichment): populate ContractAnalysis for Base tokens, add risk flags"
```

---

### Task 9: Expose crowdingRisk in candidate output

**Files:**
- Modify: `src/narrative-intelligence.ts`

- [ ] **Step 1: Verify `crowdingRisk` is computed but not in output**

Read `src/narrative-intelligence.ts` and confirm `crowdingRisk` is computed in `buildNarrativeHints()` but the returned object omits it.

- [ ] **Step 2: Add `crowdingRisk` to the return value of `buildNarrativeHints`**

```typescript
return {
  narrativeCluster: bestCluster?.label,
  symbolFamily: matchedFamily,
  nextLikelyTickers: nextLikelyTickers,
  triggerQuality,
  metaAlignmentScore,
  frontrunStrength,
  crowdingRisk,  // ADD THIS — was computed but not returned
}
```

- [ ] **Step 3: Ensure `TrendingToken` has `crowdingRisk` field in `src/types.ts`**

Verify the field exists (it should already be there). If not, add:

```typescript
crowdingRisk?: number  // 0-100, higher = more deployers watching this token
```

- [ ] **Step 4: Run all tests**

```bash
bun run test
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/narrative-intelligence.ts src/types.ts
git commit -m "feat(narrative): expose crowdingRisk in candidate output for dashboard display"
```

---

### Task 10: Final — run full test suite

- [ ] **Step 1: Run all tests**

```bash
bun run test
```
Expected: All PASS.

- [ ] **Step 2: Run typecheck**

```bash
bun run typecheck
```
Expected: No errors.

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "chore: plan-b complete — screening optimization, signal enrichment, GMGN per-chain cooldown"
```
