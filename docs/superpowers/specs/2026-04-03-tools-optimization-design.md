# Tools Optimization Design
**Date:** 2026-04-03
**Scope:** Full system optimization — data integrity, agent quality, config/wallet, relay/CLI/TUI, GMGN screening, Telegram reporting, VPS/ops, IPFS/Pinata management, web dashboard, critical bug fixes, screening signal enrichment

---

## Overview

Eleven-layer implementation approach:
1. **Layer 1 — Data Integrity:** Concurrent write protection + lesson archival
2. **Layer 2 — Agent Quality:** Stricter deploy thresholds + rate limiting + cross-chain duplicate detection
3. **Layer 3 — Config & Wallet:** Cheaper default model + simplified reward recipient logic
4. **Layer 4 — Relay + Telegram + CLI/TUI:** Retry logic, timeout guards, parallel claiming, real health checks
5. **Layer 5 — GMGN & Screening:** Per-chain cooldown, retry, adaptive cache TTL, threshold alignment
6. **Layer 6 — Telegram Reporting:** Full verbose event cards using existing format helpers (filtered by config)
7. **Layer 7 — VPS / Ops:** Non-root user, resource limits, journald logging
8. **Layer 8 — IPFS / Pinata:** Auto-unpin dead tokens, image deduplication cache, cleanup CLI
9. **Layer 9 — Web Dashboard:** Real-time control panel with full detail (React + Bun.serve + WebSocket)
10. **Layer 10 — Critical Bug Fixes:** LLM timeout, secrets leak, path traversal, merge data loss, contract analyzer
11. **Layer 11 — Signal Enrichment:** Activate unused signals (priceChange1h, buyRatio, volumeVelocity), 6h GMGN interval, ContractAnalysis for Base tokens, type cleanup

---

## Layer 1: Data Integrity

### 1a. Concurrent Write Protection (`src/state.ts`)

Add an in-process async write lock (promise-chain mutex) to `StateManager`.

- All write methods (`addToken`, `updateToken`) acquire the lock before read→write→release
- Read-only methods (`getToken`, `listTokens`, `isDeployed`) do not need the lock
- Implementation: `private writeQueue: Promise<void> = Promise.resolve()` — each write chains onto the previous, ensuring serial execution
- No external dependencies required

**Why:** Concurrent cron runs (screener + manager overlapping) could cause lost writes. The `.tmp` rename is atomic per-write but not enough when two processes read stale state before writing.

### 1b. Lesson TTL Archival (`src/lessons.ts`)

Add `archiveOldLessons()` to `LessonsManager`:

- Criteria: `createdAt` older than 30 days AND `pinned === false`
- Pinned lessons are never archived
- Archived lessons moved to `data/lessons-archive.json` (append-only, same schema)
- `archiveOldLessons()` called at `LessonsManager` init (on startup), not on every access
- If `data/lessons-archive.json` doesn't exist, create it on first archive

**Why:** `lessons.json` grows indefinitely. Prompt context is capped at 10 lessons but file I/O degrades over weeks.

---

## Layer 2: Agent Quality

### 2a. Deploy Threshold — Konservatif (`src/config/schema.ts` + `src/prompt.ts`)

**Schema changes:**
- `minVolume1h` default: `1000` → `5000`
- `minHolderCount` default: `100` → `50` (compensated by stricter volume + swaps gates)
- Add new field `minSwaps1h` with default: `15`

**Prompt changes (SCREENER):**
- Deploy criteria before: `volume1h >= $1,500 OR swaps1h >= 6`
- Deploy criteria after: `volume1h >= $5,000 AND swaps1h >= 15 AND holderCount >= 50`
- All three conditions must be met (AND, not OR)

**Why:** Previous bar too low, leading to low-quality deploys. Konservatif threshold reduces wasted gas and fee dilution.

### 2b. Rate Limiting Tool Calls (`src/agent.ts`)

Add `ToolCallTracker` class (in-file, not exported) to agent run context:

**Per-tool limits (per run):**
| Tool | Max Calls |
|------|-----------|
| `search_twitter` | 3 |
| `fetch_trending_tokens` | 3 |
| `get_token_data` | 5 |
| `get_copycat_candidates` | 2 |
| `get_base_flow` | 2 |

**Total call budget (per run):**
| Role | Budget |
|------|--------|
| SCREENER | 20 |
| MANAGER | 15 |
| GENERAL | 25 |

**Behavior when limit hit:** Tool returns `{ error: "rate_limit", message: "Tool <name> limit reached for this run (N/N)" }` — LLM sees this and stops calling.

**Implementation:** Tracker instantiated per `runAgent()` call, passed into `executeTool()` via context. No persistence, no config needed.

### 2c. Cross-Chain Duplicate Detection (`src/state.ts` + `src/tools/screening.ts`)

**New method in `StateManager`:**
```typescript
isDeployedRecently(symbol: string, windowDays = 7): {
  blocked: boolean
  reason?: string
  unblocksAt?: string  // ISO date
}
```

- Checks all deployed tokens (any sourceChain) for matching symbol (case-insensitive)
- If deployed within `windowDays` days → `blocked: true` with human-readable reason
- After window expires → `blocked: false`, re-deploy allowed

**Update `check_deploy_history` tool handler:**
- Use `isDeployedRecently()` instead of old symbol+chain check
- Return: `{ blocked, reason, unblocksAt, history: [...] }`

**Why:** Same symbol can trend on Solana then BSC days apart. Without cross-chain check we deploy twice with zero novelty.

---

## Layer 3: Config & Wallet

### 3a. Model Change (`src/config/schema.ts` + `src/agent.ts`)

All 5 model field defaults: `openai/gpt-oss-120b` → `google/gemini-flash-2.0-001`

Hardcoded fallback in `agent.ts` stays as Gemini Flash 2.0 (same model, direct API if OpenRouter fails).

### 3b. Wallet Override Simplification (`src/tools/deployer.ts` + `src/control/actions/admin.ts`)

Simplify `buildRewardRecipients()` — always 1 entry:

```typescript
function buildRewardRecipients(ourWallet: Address, feeRecipient: Address): RewardRecipient[] {
  return [{
    admin: ourWallet,        // always us — retain management rights
    recipient: feeRecipient, // where fees go — defaults to ourWallet
    bps: 10000,
    token: 'Both',
  }]
}
```

- Removes confusing 1bps/9999bps split when feeRecipient ≠ ourWallet
- `ourWallet` as `admin` retains right to call `updateRewardRecipient` if needed
- `claimTokenRewards()` / `getTokenRewards()` unchanged

Add warning log in `setWalletConfigAction`: if `tokenAdmin` set to address ≠ `ourWallet` → warn that metadata update rights for future tokens will be lost.

---

## Layer 4: Relay + Telegram + CLI/TUI

### 4a. Relay Retry (`src/relay-client.ts`)

- Timeout: 4s → 6s
- Add 2 retries with exponential backoff (200ms → 400ms) before fail
- Retryable: network errors, 5xx responses
- Non-retryable: 401/403/404 — fail immediately

### 4b. Telegram Patch Robustness (`src/telegraf-runtime.ts`)

- Wrap path lookup in try/catch — if internal path changes on library update, patch fails gracefully without crash (already partially done)
- Add explicit `log.warn` with Telegraf version if patch fails, to aid debugging

### 4c. CLI `run.ts` Timeout Guard

- Add `--timeout <minutes>` flag (default: 5)
- Use `Promise.race([agentRun, timeoutPromise])` — exit code 1 + clear message on timeout

### 4d. CLI `claim.ts` Parallel Claiming

- Replace sequential loop with `Promise.allSettled()`, max 3 concurrent claims
- Prevents nonce collision at wallet while still being faster than sequential
- Report success/fail per token as before

### 4e. CLI `wallets.ts` Address Validation

- Validate with `isAddress()` from viem before saving
- Clear error message if format invalid

### 4f. CLI `health.ts` Real Validation

- `ok: true` only if: env vars present, wallet loadable, relay reachable (if enabled)
- Add `checks: { env: boolean, wallet: boolean, relay: boolean | "disabled" }` to output

### 4g. `agent-control.ts` Write Mutex

Promise-chain mutex for all state mutations (start/stop/pause/resume/schedule). Same pattern as `StateManager`.

### 4h. `runtime-health.ts` Write Mutex

Same promise-chain mutex pattern for concurrent health snapshot writes.

---

## Layer 5: GMGN & Screening Optimization

### 5a. Per-Chain Cooldown (`src/tools/screening.ts`)

Replace `gmgnBlockedUntil: number` (global) with `gmgnBlockedUntilByChain: Map<string, number>`.

- If Solana gets 429, BSC can still fetch
- Backoff durations unchanged: 403→1hr, 429→30min
- Log includes which chain is in cooldown

### 5b. GMGN Retry + Better Error Logging

- Add 1 retry (500ms delay) before falling back to CodeTabs proxy
- If CodeTabs also fails → mark source degraded, continue to Dexscreener/GeckoTerminal
- Log failure reason per attempt (currently swallowed silently)

### 5c. Adaptive Cache TTL

Replace flat 30s TTL per entry with dynamic TTL:

| Condition | TTL |
|-----------|-----|
| Pumping: `priceChange1h > 20%` OR `swaps1h > 50` | 15s |
| Normal | 30s |
| Source in cooldown (serving stale) | 60s |

Store `{ data, fetchedAt, ttl }` per cache entry, check `Date.now() - fetchedAt < ttl` on read.

### 5d. Deploy Urgency Threshold Alignment (`src/discovery/shared/candidate-enrichment.ts`)

Remove low-bar path:
```
// REMOVE: min cross-chain ($1,500+) OR swaps ≥6 → review
```

Updated urgency logic:
```
immediate: twitter signal OR bankrbot/xTag
review:    volume1h ≥ $5,000 AND swaps1h ≥ 15
skip:      everything else
```

### 5e. `shouldUseFallback()` Alignment (`src/discovery/crosschain/trending.ts`)

```
Before: < $5k volume OR < 10 swaps  (triggers too easily)
After:  < $5k volume AND < 15 swaps (only fallback when truly weak)
```

### 5f. Signal Score Penalty Additions (`src/discovery/shared/candidate-enrichment.ts`)

New penalties to align with konservatif thresholds:
- `holderCount < 50`: **-25**
- `single_source_signal AND volume1h < $5,000`: **-30**

Existing GMGN source bonus (+70) and tier weights unchanged.

---

## Layer 6: Telegram Reporting

All cards implemented using existing `telegram-format.ts` helpers (`renderCard`, `renderSection`, `renderKeyValue`, `renderList`). No new formatting primitives.

### 6a. Screener Run Start Card

Sent when screener begins a run. Notification level: `info`.

```
🔍 Screener Run #N
Sources: GMGN ✅ · Dex ✅ · Gecko ⚠️
Candidates fetched: 8 · Passed filter: 3 · Immediate: 1
```

### 6b. Candidates Evaluated Card

Sent after LLM evaluates candidates. Shows top 3 with verdict. Notification level: `info`.

```
📋 Candidates Evaluated

🟢 $PEPE (SOL) — IMMEDIATE
   Vol $8.2k · Swaps 23 · Holders 89
   Signal: Twitter + GMGN · Score 285

🟡 $WIF (BSC) — REVIEW
   Vol $5.1k · Swaps 16 · Holders 52

🔴 $DOGE (SOL) — SKIP
   Vol $1.2k · single source · thin holders
```

### 6c. Deploy Attempt Card

Sent when deploy starts. Notification level: `action`.

```
⚙️ Deploying $PEPE on Base
Source: SOL · GMGN + Twitter
Vol $8.2k · Swaps 23 · Score 285
Uploading to Pinata...
```

### 6d. Deploy Result Card

Success — notification level: `action`:
```
✅ Deployed $PEPE
Address: 0x1234...abcd
TX: 0xabcd...1234
Pool: 10 ETH mcap · 10% LP fee
```

Fail — notification level: `warning`:
```
❌ Deploy Failed: $PEPE
Reason: Pinata upload timeout
Action: Skipped — will retry next signal
```

### 6e. Fee Claim Card

Notification level: `action`.
```
💰 Fees Claimed: $PEPE
Amount: 0.0042 ETH
Total lifetime: 0.031 ETH
```

### 6f. Manager Run Summary Card

Sent after manager run completes. Notification level: `info`.
```
📊 Manager Run Complete
Checked: 12 · Dead: 0 · Claimed: 2
Fees: 0.006 ETH · Lessons: 1
```

### Implementation

- New function `notifyScreenerStart()`, `notifyScreenerCandidates()`, `notifyDeployAttempt()`, `notifyDeployResult()`, `notifyFeeClaim()`, `notifyManagerSummary()` in `src/telegram-format.ts`
- Called from `src/agent.ts` (screener/manager run hooks) and `src/tools/handlers/deploy.ts`
- Respects existing `notificationPolicy` threshold — `info` cards suppressed if threshold is `warning` or `action`

---

## Layer 7: VPS / Ops

### 7a. Non-Root User (`ops/systemd/executor.service`)

```ini
User=executor
Group=executor
```

Add `ops/README.md` with setup: `useradd -r -s /bin/false executor` + `chown -R executor:executor /root/Executor`.

### 7b. Resource Limits

```ini
MemoryMax=512M
CPUQuota=80%
Restart=on-failure    # was: always — don't restart on clean exit
RestartSec=10         # was: 5
```

### 7c. Journald Logging

Remove `StandardOutput=append:/root/Executor/logs/runtime.out`. Use:
```ini
StandardOutput=journal
StandardError=journal
SyslogIdentifier=executor
```

App's own dated `.log` files remain. Ops monitoring via `journalctl -u executor -f`.

### 7d. Logrotate

- Remove `runtime.out` rule (now using journald)
- Dated logs: retain 14 → **30 days**
- Add `size 50M` — rotate if file exceeds 50MB regardless of time

---

## Layer 8: IPFS / Pinata Management

### 8a. Store CIDs in `state.json`

Add `ipfs` field to `DeployedToken`:
```typescript
ipfs?: {
  imageCid: string     // hash only, without "ipfs://"
  metadataCid: string
  unpinnedAt?: string  // ISO date, set after unpin
}
```

Populated on successful deploy. Enables all subsequent cleanup operations.

### 8b. Auto-Unpin on Token Death (`src/lessons.ts` + `src/tools/handlers/deploy.ts`)

When manager calls `update_token_status(status: "dead")`:
- Read `ipfs.imageCid` + `ipfs.metadataCid` from state
- Call Pinata `DELETE /pinning/unpin/{CID}` for both
- Log result but do not fail if unpin errors (already manually removed, etc.)
- Set `ipfs.unpinnedAt` in state as confirmation

### 8c. Image URL→CID Deduplication Cache (`src/tools/deployer.ts`)

Before uploading image, check `data/pinata-cache.json`:
```typescript
Record<imageUrl, { cid: string, pinnedAt: string }>
```

- If URL already uploaded → reuse CID, skip upload entirely
- Cache persisted to disk, loaded at startup
- Cache TTL: 7 days (re-upload after expiry to ensure still pinned)
- On cache hit: log "Reusing existing IPFS image for {url}"

Metadata not deduplicated (name/symbol unique per token), but image reuse covers the common case where multiple deployments use the same source token logo.

### 8d. CLI: `executor ipfs cleanup`

Manual unpin for dead tokens whose assets were not yet cleaned up:
```
$ executor ipfs cleanup
Found 12 dead tokens with pinned assets
Unpinning... [████████████] 12/12
Freed: 24 files (12 images + 12 metadata)
```

- Reads all dead tokens from state where `ipfs` set and `ipfs.unpinnedAt` absent
- Sequential unpin with progress indicator
- Updates `ipfs.unpinnedAt` in state on success

### 8e. CLI: `executor ipfs status`

Shows current Pinata usage estimate:
```
$ executor ipfs status
Active tokens:  20 (40 pinned files)
Dead + pinned:  12 (24 files — run cleanup)
Cache entries:  156 hits saved (156 uploads avoided)
```

### Implementation Notes

- New `unpinFromPinata(cid: string): Promise<void>` helper in `src/tools/deployer.ts`
- New `data/pinata-cache.json` loaded by `PinataCache` class in same file
- `update_token_status` tool handler triggers unpin as side-effect (non-blocking, errors logged)
- New CLI subcommands added to `src/cli/commands/` as `ipfs.ts`

---

## Layer 9: Web Dashboard (Expanded)

### Info Architecture: Dashboard > Telegram

Dashboard always shows **full detail**. Telegram is filtered by `notificationLevel` config.

| Data | Telegram | Dashboard |
|------|----------|-----------|
| Deploy event | Card (filtered by level) | Full detail: TX, IPFS, pool, scoring |
| Screener candidates | Top 3 (if level=info) | All 20 candidates + raw GMGN 100 |
| Scoring breakdown | ❌ | ✅ All score components per candidate |
| Skipped candidates | ❌ | ✅ With reason (low volume, cooling meta, etc.) |
| Agent reasoning chain | ❌ | ✅ Full tool call log + LLM responses |
| buyRatio / volumeVelocity | ❌ | ✅ Live in candidate cards |
| ctoLikelihood / crowdingRisk | ❌ | ✅ Shown in candidate detail |
| Copycat board | ❌ | ✅ Dedicated `/copycat` page |
| Historical screening runs | ❌ | ✅ Per-run history with all decisions |
| Raw GMGN pool (pre-filter) | ❌ | ✅ "Raw Pool" tab, 100 candidates |
| ContractAnalysis | ❌ | ✅ mint/tax/blacklist flags per Base token |
| Source health timeline | ❌ | ✅ Sparkline per source (GMGN/Dex/Gecko) |

### Pages (Updated)

**`/` — Overview**
Wallet balance (ETH + USD live), agent status with next run countdown, token counts, total fees claimed, source health sparklines (GMGN/Dex/Gecko/Twitter status timeline).

**`/screener` — Live Screener Feed**
Two tabs:
- **Shortlist** (4-10 candidates shown to LLM): signal tier badge, score components, verdict with reasoning. Expandable per candidate to show all 40+ fields including buyRatio, volumeVelocity, ctoLikelihood, crowdingRisk.
- **Raw Pool** (all 100 GMGN candidates pre-filter): table with volume/swaps/holders, filter reason shown for each token that was excluded.

Beneath both tabs: live agent reasoning stream (tool calls + LLM text in real-time via WebSocket).

**`/tokens` — Token Registry**
Virtual-scrolled table with all fields. Click → detail panel: full TrendingToken fields at deploy time, snapshot history chart, IPFS links, ContractAnalysis flags.

**`/copycat` — Copycat Board**
Dedicated page showing `get_copycat_candidates` output: copycat-ready cross-chain tokens with copycatRationale, crowdingRisk, imageUrl preview. One-click to trigger GENERAL agent for manual deploy proposal.

**`/logs` — Log Viewer**
Real-time log stream. Filter by agent + level. Shows tool call arguments and results (collapsed by default, expandable).

**`/config` — Configuration**
Full config form: screening thresholds, fees, quiet hours, model, wallet overrides. All saved with server-side Zod validation. Live preview of what current config means (e.g., "Deploys if vol ≥ $5k AND swaps ≥ 15 AND holders ≥ 50").

**`/ipfs` — IPFS Status**
Active vs dead pins, cache hit rate, "Run Cleanup" with live progress.

**`/control` — Agent Control**
Start/stop/pause with confirm dialogs. Schedule controls. "Run Now" triggers single cycle with live output stream.

**`/history` — Screening History**
Per-run timeline: timestamp, candidates seen, decision made, deploy result. Click run → full candidate board snapshot at that time.

### Stack & Optimizations (unchanged from previous design)
- `Bun.serve()` + React TSX + Tailwind, no Vite/Express
- WebSocket diff-based updates, virtual scrolling, debounced 100ms
- Auth: single password, httpOnly cookie, rate-limited login (5 attempts/15min)
- PWA manifest, bottom nav on mobile, touch targets ≥44px
- CSRF tokens on all mutations, server-side Zod validation on all config saves

---

## Layer 11: Signal Enrichment & Type Cleanup

### 11a. Activate `priceChange1h` in Scoring (`src/discovery/shared/candidate-enrichment.ts`)

Currently captured from GMGN/Dex but never used. Add momentum bonus to signal score:
```
priceChange1h > 50%: +20
priceChange1h > 20%: +10
priceChange1h < -10%: -15 (fading momentum penalty)
```

### 11b. Activate `buyRatio` in Scoring

`buyRatio` = buy txns / total txns. High ratio = bullish pressure:
```
buyRatio > 0.75: +15
buyRatio > 0.60: +8
buyRatio < 0.40: -10 (sell pressure)
```
Show in dashboard candidate cards. Add `riskFlag: "sell_pressure"` if buyRatio < 0.4.

### 11c. Activate `volumeVelocity` in Scoring

`volumeVelocity` = volume1h acceleration vs 24h average. Signal of accelerating momentum:
```
volumeVelocity > 3.0: +20 (1h vol is 3x the hourly average)
volumeVelocity > 1.5: +10
```
Show in dashboard. Add to candidate card display.

### 11d. GMGN 6h Interval Parallel Fetch (`src/tools/screening.ts`)

Fetch `1h` and `6h` trending simultaneously:
- `1h`: immediate movers (current logic)
- `6h`: sustained momentum tokens that pumped earlier but still strong

Merge results, dedup by chain:address. Tokens in both intervals get `crossSourceCount` bump (+1) and `multiInterval: true` flag. This surfaces tokens with sustained runs, not just flash pumps.

### 11e. ContractAnalysis for Base Tokens (`src/contract-extractor.ts` + `src/contract-analyzer.ts`)

`ContractAnalysis` type exists but is never populated. Implement for Base-native tokens:
- Called during candidate enrichment for `chain === 'base'` tokens
- Results: `isVerified`, `hasMint`, `hasTax`, `hasBlacklist`, `features[]`
- Add risk flags: `"unverified_contract"` if not verified, `"has_mint"` if mintable
- Show in dashboard token detail and screener candidate cards
- Do NOT block deploy — informational only, LLM uses as context

### 11f. Remove `confidenceDecay` Field (`src/types.ts`)

`confidenceDecay` is computed but never referenced by any scoring, display, or prompt logic. Remove from `TrendingToken` type and all places that set it to reduce noise.

### 11g. Copycat `crowdingRisk` Display

`crowdingRisk` is computed in `narrative-intelligence.ts` but never shown. Surface in:
- Dashboard `/copycat` page: color-coded risk indicator (green/yellow/red)
- Candidate detail modal in `/screener` page
- Do not send to Telegram (noise for this metric)

---

## Files Touched

| File | Layer | Change |
|------|-------|--------|
| `src/state.ts` | 1, 2 | Write mutex + `isDeployedRecently()` |
| `src/lessons.ts` | 1 | `archiveOldLessons()` + init call |
| `src/config/schema.ts` | 2, 3 | Threshold + model defaults + `minSwaps1h` |
| `src/prompt.ts` | 2 | Updated screener deploy criteria |
| `src/agent.ts` | 2, 3, 10 | `ToolCallTracker` + fallback model + notify hooks + LLM timeout + exponential backoff |
| `src/tools/deployer.ts` | 3, 8 | Simplified `buildRewardRecipients()` + `unpinFromPinata()` + `PinataCache` |
| `src/control/actions/admin.ts` | 3 | tokenAdmin warning |
| `src/tools/screening.ts` | 2, 5, 11 | Per-chain cooldown + retry + adaptive TTL + 6h interval fetch |
| `src/discovery/crosschain/trending.ts` | 5 | `shouldUseFallback()` threshold |
| `src/discovery/shared/candidate-enrichment.ts` | 5, 11 | Urgency logic + penalties + priceChange1h + buyRatio + volumeVelocity scoring |
| `src/relay-client.ts` | 4 | Retry + extended timeout |
| `src/telegraf-runtime.ts` | 4 | Patch failure warning |
| `src/telegram-format.ts` | 6 | 6 new notify functions |
| `src/tools/handlers/deploy.ts` | 6, 8 | notifyDeployAttempt/Result + CID storage + unpin trigger |
| `src/agent-control.ts` | 4 | Write mutex |
| `src/runtime-health.ts` | 4 | Write mutex |
| `src/cli/commands/run.ts` | 4 | Timeout guard |
| `src/cli/commands/claim.ts` | 4 | Parallel claiming |
| `src/cli/commands/wallets.ts` | 4 | Address validation |
| `src/cli/commands/health.ts` | 4 | Real health checks |
| `src/cli/commands/ipfs.ts` | 8 | `ipfs cleanup` + `ipfs status` (new file) |
| `ops/systemd/executor.service` | 7 | Non-root + limits + journald |
| `ops/logrotate/executor` | 7 | 30-day retain + size limit |
| `ops/README.md` | 7 | Setup instructions (new file) |
| `src/dashboard/server.ts` | 9 | Bun.serve() + routes + WebSocket hub |
| `src/dashboard/auth.ts` | 9 | Session management + rate limiting |
| `src/dashboard/ws-hub.ts` | 9 | Diff-based broadcast to clients |
| `src/dashboard/frontend/index.html` | 9 | Entry point |
| `src/dashboard/frontend/app.tsx` | 9 | React router + layout |
| `src/dashboard/frontend/pages/` | 9 | Overview, Tokens, Screener, Copycat, Logs, Config, IPFS, Control, History |
| `src/dashboard/frontend/components/` | 9 | Card, Badge, Table, LogViewer, StatCard, CandidateCard |
| `src/agent.ts` | 10 | LLM timeout + exponential backoff |
| `src/config/secrets.ts` | 10 | Mask secrets in errors + format validation |
| `src/config/runtime-overrides.ts` | 10 | Path traversal fix + fee min<max validation |
| `src/single-flight.ts` | 10 | Timeout + generic return type |
| `src/contract-analyzer.ts` | 10, 11 | Fix isVerified + regex + populate for Base tokens |
| `src/contract-extractor.ts` | 11 | Called during Base candidate enrichment |
| `src/discovery/base/merge.ts` | 10 | Fix data loss — merge fields properly |
| `src/config.ts` | 10 | saveConfig race condition fix |
| `src/intelligence-history.ts` | 10 | Atomic writes + 90-day retention |
| `src/source-alerts.ts` | 10 | Bounded alert history + error message sanitization |
| `src/wallet.ts` | 10 | RPC retry + address validation |
| `src/types.ts` | 11 | Remove `confidenceDecay`, add `multiInterval` flag |
| `src/narrative-intelligence.ts` | 11 | Surface `crowdingRisk` in candidate output |

---

## Layer 9: Web Dashboard

### Stack
- **Server:** `Bun.serve()` with built-in WebSocket — no Express
- **Frontend:** React (TSX) + Tailwind via HTML import — no Vite
- **Auth:** Single password (`DASHBOARD_PASSWORD` in `.env`), httpOnly session cookie, 24h TTL
- **Design:** Dark mode card UI, mobile-responsive, PWA-ready

### Pages

**`/` — Overview**
Live stats via WebSocket: wallet balance (ETH + USD), agent status (running/paused + next run countdown), token counts (active/dead/pending), total fees claimed all-time. Auto-reconnects if WS drops.

**`/tokens` — Token Registry**
Virtual-scrolled table: name, symbol, source chain, status badge, 24h volume, fees claimed, deployed at. Filter by status. Click → detail modal with TX hash, Basescan link, IPFS links, snapshot history chart.

**`/screener` — Live Screener Feed**
Real-time candidate cards pushed via WebSocket during screener run: signal tier badge, vol/swaps/holders, verdict (IMMEDIATE/REVIEW/SKIP). Live log stream from screener agent below.

**`/logs` — Log Viewer**
Real-time log stream via WebSocket. Filter by agent and level. Virtual scroll, max 500 lines in memory. Auto-scroll toggle. Export as text.

**`/config` — Configuration**
Form editor for all config sections: screening thresholds, fees, quiet hours, model. Wallet overrides with address validation. Save triggers server-side Zod validation before persist.

**`/ipfs` — IPFS Status**
Active pins, dead tokens pending cleanup, cache hit rate. "Run Cleanup" button with live progress via WebSocket.

**`/control` — Agent Control**
Start/stop/pause screener and manager. Set interval. Schedule start/stop. "Run Now" button. Confirm dialog for all destructive actions.

### Optimizations

**Performance**
- WebSocket sends diffs only: `{ type, patch }` not full state
- Virtual scrolling for logs and token table
- Static assets cached with `Cache-Control: max-age=86400`
- Log stream debounced 100ms — batch multiple lines per frame

**Security**
- Rate limit login: 5 attempts per 15 min per IP → lockout
- CSRF token on all POST/PATCH requests
- Session invalidated on `DASHBOARD_PASSWORD` change
- All config saves validated server-side (Zod) before persist

**Mobile UX**
- PWA manifest + service worker for "Add to Home Screen"
- Bottom navigation bar on mobile
- Touch targets minimum 44px, swipe to dismiss modals

**Real-time Resilience**
- WebSocket auto-reconnect with exponential backoff
- Staleness indicator: yellow if >30s no update, red if WS disconnected
- Toast notifications for deploy success/fail (parallel with Telegram)

### Auth Flow
1. `GET /login` → login page
2. `POST /login` with password → set `session=<random-token>` httpOnly cookie
3. All other routes: middleware checks cookie → redirect to `/login` if missing/invalid
4. `POST /logout` → invalidate session

---

## Layer 10: Critical Bug Fixes

### 10a. LLM Request Timeout (`src/agent.ts`)
Add `signal: AbortSignal.timeout(120_000)` (2 min) to `client.chat.completions.create()`. Catches `TimeoutError` separately from other errors — logs clearly and counts as a retryable failure.

### 10b. Exponential Backoff on Retry (`src/agent.ts`)
Replace flat `2000 * (i + 1)` with exponential: `Math.min(1000 * 2 ** attempt, 30_000)`. Caps at 30s to avoid excessive waits.

### 10c. Secrets Protection (`src/config/secrets.ts`)
- Catch Zod parse errors before they reach the logger — replace actual values with `[REDACTED]` in error message
- Add format validation: private keys must match `/^0x[0-9a-fA-F]{64}$/`, wallet addresses validated via viem `isAddress()`
- `EXECUTOR_RELAY_TIMEOUT_MS`: parse as integer, validate positive number

### 10d. Path Traversal Fix (`src/config/runtime-overrides.ts`)
- Resolve `rootDir` with `path.resolve()` and assert it starts with the expected project root
- Throw if resolved path escapes project directory

### 10e. Fee Min/Max Validation (`src/config/runtime-overrides.ts`)
- Add cross-field validation: `minFeePercent` must be ≤ `maxFeePercent`
- Throw descriptive error if violated

### 10f. Single-Flight Timeout + Type Fix (`src/single-flight.ts`)
- Add optional `timeoutMs` parameter (default: 60_000)
- If `fn()` exceeds timeout → reject with `TimeoutError`, reset `inFlight` flag
- Fix return type: `Promise<string>` → `Promise<T>` (generic)

### 10g. Contract Analyzer Fixes (`src/contract-analyzer.ts`)
- `isVerified`: set to `true` only if source code is non-null and non-empty
- Regex patterns: scope to function definitions only (match `function mint(`, not comments)
- Add negative lookahead to exclude comment lines (`//`, `/*`)

### 10h. Merge Data Loss Fix (`src/discovery/base/merge.ts`)
- Instead of picking one object and discarding the other, explicitly merge fields:
  - Numeric fields: take `Math.max()` only for scores/signals; use most-recent for timestamps
  - `holderCount`: take average, not max
  - Array fields (tags, riskFlags): union deduplicated
  - String fields: prefer newer object's value

### 10i. SaveConfig Race Condition (`src/config.ts`)
- Add same promise-chain write mutex pattern as `StateManager`
- All `saveConfig()` calls serialize through queue

### 10j. Intelligence History Fixes (`src/intelligence-history.ts`)
- Use write-temp-then-rename atomic pattern (already used in state.ts)
- Add retention: keep max 90 daily snapshots, prune oldest on write

### 10k. Source Alerts Hardening (`src/source-alerts.ts`)
- Cap `lastAlertKeys` Map at 100 entries (prune oldest on overflow)
- Sanitize error messages before Telegram: max 200 chars, strip stack traces

### 10l. Wallet RPC Retry (`src/wallet.ts`)
- Add 2 retries with 500ms backoff on `getEthBalance()`
- Add explicit `isAddress()` validation before address casts

---

## Testing

| File | What to test |
|------|-------------|
| `src/state.test.ts` | Concurrent writes, `isDeployedRecently()` with various windows |
| `src/lessons.test.ts` | Archival: pinned kept, old unpinned archived, recent kept |
| `src/agent.test.ts` | Rate limit per-tool + total budget, LLM timeout, exponential backoff |
| `src/tools/screening.test.ts` | Per-chain cooldown, adaptive TTL, duplicate detection |
| `src/discovery/shared/candidate-enrichment.test.ts` | Urgency threshold changes, new penalties |
| `src/tools/deployer.test.ts` | Single-entry reward recipients, PinataCache hit/miss, unpin logic |
| `src/relay-client.test.ts` | Retry logic: retryable vs non-retryable errors |
| `src/cli/commands/health.test.ts` | ok=false when wallet/relay fails |
| `src/telegram-format.test.ts` | New card render functions |
| `src/single-flight.test.ts` | Timeout, concurrent calls, rejection handling |
| `src/contract-analyzer.test.ts` | isVerified logic, regex false-positive cases |
| `src/discovery/base/merge.test.ts` | Field merging correctness, holderCount average |
| `src/config.test.ts` | saveConfig concurrent writes, secrets redaction |
| `src/dashboard/auth.test.ts` | Login rate limiting, session expiry, CSRF |
| `src/discovery/shared/candidate-enrichment.test.ts` | priceChange1h/buyRatio/volumeVelocity scoring |
| `src/tools/screening.test.ts` | 6h interval merge, dedup across intervals |
| `src/contract-analyzer.test.ts` | Base token ContractAnalysis population |
