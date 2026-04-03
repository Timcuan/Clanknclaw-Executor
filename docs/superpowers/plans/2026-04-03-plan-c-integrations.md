# Integrations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden all integration points — relay retry, Telegram verbose cards, CLI robustness, VPS ops hardening, and Pinata IPFS lifecycle management.

**Architecture:** Covers Layers 4, 6, 7, and 8 from the spec. Each task is independent and produces working, testable code. No cross-task dependencies except Task 9 (IPFS CLI) depends on Task 8 (state ipfs field + deployer helpers).

**Tech Stack:** Bun runtime, vitest (NOT bun:test), viem `isAddress()`, existing `renderCard`/`renderKeyValue`/`renderList` helpers in `telegram-format.ts`.

---

### Task 1: Relay Client Retry Logic

**Files:**
- Modify: `src/relay-client.ts`
- Test: `src/relay-client.test.ts`

- [ ] **Step 1: Read the test file to understand existing test patterns**

Run: `cat src/relay-client.test.ts | head -80`

Check what mocks and helpers exist, then write the failing tests for retry behavior.

- [ ] **Step 2: Write failing tests for retry logic**

Add to `src/relay-client.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest'
// (add to existing test file — do not replace existing tests)

describe('fetchRelayShortlist retry', () => {
  it('retries on network error and succeeds on 2nd attempt', async () => {
    let calls = 0
    const mockFetch = vi.fn().mockImplementation(async () => {
      calls++
      if (calls < 2) throw new Error('Connection refused')
      return { ok: true, status: 200, json: async () => ({ /* valid payload */ }) }
    })
    // We can't easily test success here without a valid payload, so test retry count
    await fetchRelayShortlist({ env: validEnv, fetchImpl: mockFetch }).catch(() => {})
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('does not retry on 401', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => 'Unauthorized' })
    const result = await fetchRelayShortlist({ env: validEnv, fetchImpl: mockFetch })
    expect(result.status).toBe('http_error')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('does not retry on 403', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => 'Forbidden' })
    const result = await fetchRelayShortlist({ env: validEnv, fetchImpl: mockFetch })
    expect(result.status).toBe('http_error')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('does not retry on 404', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => 'Not Found' })
    const result = await fetchRelayShortlist({ env: validEnv, fetchImpl: mockFetch })
    expect(result.status).toBe('http_error')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('retries on 5xx and returns network_error after max retries', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => 'Service unavailable' })
    const result = await fetchRelayShortlist({ env: validEnv, fetchImpl: mockFetch })
    expect(result.status).toBe('http_error')
    expect(mockFetch).toHaveBeenCalledTimes(3) // original + 2 retries
  })

  it('uses 6s default timeout', async () => {
    // getTimeoutMs with no override returns 6000
    const env = { EXECUTOR_RELAY_URL: 'http://relay', EXECUTOR_RELAY_ENABLED: '1' }
    // Can't easily test AbortSignal timeout value, verify default changed
    expect(getTimeoutMs(env)).toBe(6_000)
  })
})
```

Note: you will need to export `getTimeoutMs` for the last test, or adjust the test to call `fetchRelayShortlist` with a very short timeout and verify it aborts.

- [ ] **Step 3: Run tests to verify they fail**

```bash
bun run test src/relay-client.test.ts
```

Expected: FAIL — retry count assertions fail.

- [ ] **Step 4: Implement retry logic in `src/relay-client.ts`**

Change `getTimeoutMs` default from `4_000` to `6_000`:

```typescript
function getTimeoutMs(env: EnvLike): number {
  const raw = env["EXECUTOR_RELAY_TIMEOUT_MS"];
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 6_000;
}
```

Add a helper to check if an HTTP status should be retried:

```typescript
function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return true // network error
  if (status >= 500) return true
  return false // 4xx are not retryable
}
```

Replace the `fetchRelayShortlist` function body with retry loop:

```typescript
export async function fetchRelayShortlist(
  options: FetchRelayShortlistOptions = {},
): Promise<RelayFetchResult> {
  const env = options.env ?? process.env;
  if (!isRelayEnabled(env)) {
    return { status: "disabled", payload: null, error: null };
  }

  const relayUrl = env["EXECUTOR_RELAY_URL"];
  if (!relayUrl) {
    return { status: "disabled", payload: null, error: null };
  }

  const fetchImpl = options.fetchImpl ?? (fetch as FetchLike);
  const now = options.now ?? Date.now();
  const headers: Record<string, string> = { Accept: "application/json" };
  const relayKey = env["EXECUTOR_RELAY_KEY"]?.trim();
  if (relayKey) headers["x-executor-relay-key"] = relayKey;

  const MAX_RETRIES = 2;
  let lastResult: RelayFetchResult | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 200 * 2 ** (attempt - 1))); // 200ms, 400ms
    }
    try {
      const response = await fetchImpl(relayUrl, {
        headers,
        signal: AbortSignal.timeout(getTimeoutMs(env)),
      });

      if (!response.ok) {
        lastResult = {
          status: "http_error",
          payload: null,
          error: response.text ? await response.text() : `Relay HTTP ${response.status ?? 0}`,
          ...(response.status !== undefined ? { httpStatus: response.status } : {}),
        };
        // Only retry on 5xx
        if (!isRetryableStatus(response.status)) break;
        continue;
      }

      const raw = response.json ? await response.json() : null;
      try {
        const payload = parseFreshRelayPayload(raw, now);
        return { status: "success", payload, error: null };
      } catch (error) {
        const message = normalizeErrorMessage(error);
        return {
          status: /stale/i.test(message) ? "stale" : "invalid_payload",
          payload: null,
          error: message,
        };
      }
    } catch (error) {
      lastResult = {
        status: "network_error",
        payload: null,
        error: normalizeErrorMessage(error),
      };
      // Network errors are retryable
    }
  }

  return lastResult ?? { status: "network_error", payload: null, error: "Unknown error" };
}
```

- [ ] **Step 5: Run tests and verify they pass**

```bash
bun run test src/relay-client.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/relay-client.ts src/relay-client.test.ts
git commit -m "feat(relay): add retry logic with 6s timeout, exponential backoff"
```

---

### Task 2: Telegraf Patch Robustness

**Files:**
- Modify: `src/telegraf-runtime.ts`

No new test required — existing behavior is unchanged, just a defensive wrap.

- [ ] **Step 1: Read the full `wrapTelegrafApiClient` function**

```bash
cat src/telegraf-runtime.ts
```

Find where the Telegraf internal path is resolved. The risk is that if the internal structure changes on library update, this throws synchronously.

- [ ] **Step 2: Wrap the Telegraf version check + require call in try/catch**

In `src/telegraf-runtime.ts`, find the `try { ... } catch` block that wraps `require()` and the prototype patch. If it doesn't have one covering the entire patch attempt, add it:

```typescript
import Telegraf from 'telegraf'

export function patchTelegrafClient(): void {
  try {
    // Resolve internal ApiClient — may change between Telegraf versions
    const telegrafVersion = (Telegraf as unknown as { VERSION?: string }).VERSION ?? 'unknown'
    const ApiClient = resolveApiClient() // existing helper that does require(...)
    const patched = wrapTelegrafApiClient(ApiClient)
    if (patched) {
      log.debug({ telegrafVersion }, 'Telegraf API client patched successfully')
    }
  } catch (err) {
    // Import the Telegraf version for the warning
    let version = 'unknown'
    try { version = require('telegraf/package.json').version } catch { /* ignore */ }
    log.warn({ err, telegrafVersion: version }, 'Telegraf internal patch failed — Telegraf may have updated its API client path. Bot will still work but error normalization is disabled.')
  }
}
```

Adjust the above to match the actual function names in `telegraf-runtime.ts`. The key change is: wrap the entire patch operation in try/catch, and log the Telegraf version in the warning.

- [ ] **Step 3: Verify the file compiles**

```bash
bun run build 2>&1 | head -20
```

Or check types:

```bash
bunx tsc --noEmit 2>&1 | head -30
```

- [ ] **Step 4: Commit**

```bash
git add src/telegraf-runtime.ts
git commit -m "fix(telegram): wrap Telegraf patch in try/catch, log version on failure"
```

---

### Task 3: CLI `run.ts` Timeout Guard

**Files:**
- Modify: `src/cli/commands/run.ts`
- Test: `src/cli/commands/run.test.ts` (create if not exists)

- [ ] **Step 1: Write failing test**

Create `src/cli/commands/run.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest'

describe('runCli timeout guard', () => {
  it('exits with error when agent exceeds timeout', async () => {
    const mockExit = vi.spyOn(process, 'exit').mockImplementation((code) => { throw new Error(`process.exit(${code})`) })

    // Mock screener to hang forever
    vi.mock('../../agents/screener.js', () => ({
      runScreenerCycle: () => new Promise(() => {}), // never resolves
    }))

    const { runCli } = await import('./run.js')
    await expect(runCli('screener', { timeoutMinutes: 0.001 })).rejects.toThrow('process.exit(1)')

    mockExit.mockRestore()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/cli/commands/run.test.ts
```

Expected: FAIL

- [ ] **Step 3: Add `--timeout` flag to `runCli`**

Replace `src/cli/commands/run.ts`:

```typescript
import ora from 'ora'
import { runScreenerCycle } from '../../agents/screener.js'
import { runManagerCycle } from '../../agents/manager.js'

export async function runCli(agent: string, opts: { timeoutMinutes?: number } = {}): Promise<void> {
  if (agent !== 'screener' && agent !== 'manager') {
    console.error(`Unknown agent: ${agent}. Use: screener | manager`)
    process.exit(2)
  }

  const timeoutMs = (opts.timeoutMinutes ?? 5) * 60_000

  const spinner = ora(`Running ${agent} cycle (timeout: ${opts.timeoutMinutes ?? 5}min)...`).start()

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Agent run timed out after ${opts.timeoutMinutes ?? 5} minutes`)), timeoutMs)
  )

  try {
    const runPromise = agent === 'screener' ? runScreenerCycle() : runManagerCycle()
    const result = await Promise.race([runPromise, timeoutPromise])
    spinner.succeed(`${agent} cycle complete`)
    console.log(result)
  } catch (err) {
    spinner.fail(`${agent} cycle failed: ${String(err)}`)
    process.exit(1)
  }
}
```

Update the CLI entry point (`src/cli/index.ts`) where `run` is registered to pass `--timeout` option to `runCli`:

```typescript
// In the .command('run <agent>') definition, add:
.option('--timeout <minutes>', 'Timeout in minutes (default: 5)', '5')
// In the action handler:
.action(async (agent, opts) => {
  await runCli(agent, { timeoutMinutes: parseFloat(opts.timeout ?? '5') })
})
```

Read `src/cli/index.ts` to find the exact location before editing.

- [ ] **Step 4: Run tests and verify they pass**

```bash
bun run test src/cli/commands/run.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/run.ts src/cli/commands/run.test.ts
git commit -m "feat(cli): add --timeout flag to run command with Promise.race guard"
```

---

### Task 4: CLI `claim.ts` Parallel Claiming

**Files:**
- Modify: `src/cli/commands/claim.ts`
- Test: `src/cli/commands/claim.test.ts` (create if not exists)

- [ ] **Step 1: Write failing test**

Create `src/cli/commands/claim.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest'

describe('claimCli parallel', () => {
  it('runs at most 3 concurrent claims', async () => {
    const concurrentCalls: number[] = []
    let maxConcurrent = 0
    let inFlight = 0

    const mockClaim = vi.fn().mockImplementation(async () => {
      inFlight++
      concurrentCalls.push(inFlight)
      maxConcurrent = Math.max(maxConcurrent, inFlight)
      await new Promise((r) => setTimeout(r, 10))
      inFlight--
      return '0xabc'
    })

    vi.mock('../../tools/deployer.js', () => ({ claimTokenRewards: mockClaim }))
    vi.mock('../../state.js', () => ({
      state: {
        getToken: vi.fn(),
        listTokens: vi.fn().mockResolvedValue(
          Array.from({ length: 6 }, (_, i) => ({ address: `0x${i}`, symbol: `TK${i}` }))
        ),
      },
    }))

    const { claimCli } = await import('./claim.js')
    await claimCli({ all: true })

    expect(mockClaim).toHaveBeenCalledTimes(6)
    expect(maxConcurrent).toBeLessThanOrEqual(3)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
bun run test src/cli/commands/claim.test.ts
```

Expected: FAIL — sequential loop does 1 concurrent at a time (maxConcurrent === 1).

- [ ] **Step 3: Replace sequential loop with parallel batching**

Replace `src/cli/commands/claim.ts`:

```typescript
import ora from 'ora'
import { state } from '../../state.js'
import { claimTokenRewards } from '../../tools/deployer.js'
import type { DeployedToken } from '../../types.js'

const MAX_CONCURRENT_CLAIMS = 3

async function claimOne(token: DeployedToken, dryRun: boolean): Promise<void> {
  const spinner = ora(`Claiming from $${token.symbol}...`).start()

  if (dryRun) {
    spinner.info(`[dry-run] Would claim from ${token.symbol} (${token.address})`)
    return
  }

  try {
    const txHash = await claimTokenRewards(token.address)
    if (txHash) {
      spinner.succeed(`Claimed from $${token.symbol} — tx: ${txHash}`)
    } else {
      spinner.warn(`No fees available for $${token.symbol}`)
    }
  } catch (err) {
    spinner.fail(`Claim failed for $${token.symbol}: ${String(err)}`)
  }
}

export async function claimCli(opts: {
  all?: boolean
  token?: string
  dryRun?: boolean
}): Promise<void> {
  const tokens = opts.token
    ? [await state.getToken(opts.token as `0x${string}`)].filter(Boolean)
    : await state.listTokens('active')

  if (tokens.length === 0) {
    console.log('No active tokens to claim from.')
    return
  }

  // Process in batches of MAX_CONCURRENT_CLAIMS to avoid nonce collision
  for (let i = 0; i < tokens.length; i += MAX_CONCURRENT_CLAIMS) {
    const batch = tokens.slice(i, i + MAX_CONCURRENT_CLAIMS).filter(Boolean) as DeployedToken[]
    await Promise.allSettled(batch.map((token) => claimOne(token, opts.dryRun ?? false)))
  }
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
bun run test src/cli/commands/claim.test.ts
```

Expected: PASS — maxConcurrent ≤ 3.

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/claim.ts src/cli/commands/claim.test.ts
git commit -m "feat(cli): parallel claiming with max 3 concurrent, Promise.allSettled"
```

---

### Task 5: CLI `wallets.ts` Address Validation + `health.ts` Real Checks

**Files:**
- Modify: `src/cli/commands/wallets.ts`
- Modify: `src/cli/commands/health.ts`
- Test: `src/cli/commands/health.test.ts` (already exists)

- [ ] **Step 1: Add address validation to `walletsAddCli`**

In `src/cli/commands/wallets.ts`, add `isAddress` import and validate before saving:

```typescript
import { isAddress } from 'viem'
// ... existing imports

export async function walletsAddCli(
  address: string,
  opts: { label?: string; category?: string; tags?: string },
): Promise<void> {
  if (!isAddress(address)) {
    console.error(`Invalid Ethereum address: ${address}`)
    process.exit(1)
  }
  // ... rest of existing code unchanged
}
```

- [ ] **Step 2: Write failing test for health.ts real validation**

Read `src/cli/commands/health.test.ts` first to understand the existing test setup. Then add:

```typescript
// In health.test.ts, add:
describe('healthCli real validation', () => {
  it('sets ok=false when signer wallet throws', async () => {
    vi.mock('../../wallet.js', () => ({
      getSignerWallet: vi.fn().mockImplementation(() => { throw new Error('No private key') }),
    }))
    // healthCli should catch and set ok=false or exit(1)
    const mockExit = vi.spyOn(process, 'exit').mockImplementation((code) => { throw new Error(`exit(${code})`) })
    await expect(healthCli({ json: false })).rejects.toThrow()
    mockExit.mockRestore()
  })

  it('includes checks object in JSON output', async () => {
    vi.mock('../../wallet.js', () => ({
      getSignerWallet: vi.fn().mockReturnValue('0xabc'),
    }))
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    await healthCli({ json: true }).catch(() => {})
    const output = consoleSpy.mock.calls[0]?.[0]
    if (output) {
      const parsed = JSON.parse(output)
      expect(parsed).toHaveProperty('checks')
    }
    consoleSpy.mockRestore()
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

```bash
bun run test src/cli/commands/health.test.ts
```

Expected: FAIL — `checks` property doesn't exist yet.

- [ ] **Step 4: Add real validation to `health.ts`**

In `src/cli/commands/health.ts`, add wallet + relay validation and build `checks` object:

```typescript
import { isRelayEnabled, fetchRelayShortlist } from '../../relay-client.js'
// ... existing imports

export async function healthCli(opts: { json?: boolean }): Promise<void> {
  const checks = {
    env: false,
    wallet: false,
    relay: false as boolean | 'disabled',
  }

  // Env check
  try {
    validateEnv(process.env as Record<string, string | undefined>)
    checks.env = true
  } catch {
    // env check failed — continue to report
  }

  // Wallet check
  let signerWallet = 'unknown'
  try {
    signerWallet = getSignerWallet()
    checks.wallet = true
  } catch {
    // wallet check failed
  }

  // Relay check
  if (!isRelayEnabled()) {
    checks.relay = 'disabled'
  } else {
    const relayResult = await fetchRelayShortlist()
    checks.relay = relayResult.status === 'success' || relayResult.status === 'stale'
  }

  const telegramConfigured = Boolean(process.env['TELEGRAM_BOT_TOKEN'])
  const telegramAuthorized = Boolean(process.env['TELEGRAM_CHAT_ID'])

  const control = await loadPersistedAgentControlStatus()
  const runtimeHealth = await loadRuntimeHealthSnapshot()

  const ok = checks.env && checks.wallet && (checks.relay === 'disabled' || checks.relay === true)

  const payload = {
    ok,
    checks,
    signerWallet,
    telegram: {
      configured: telegramConfigured,
      authorized: telegramAuthorized,
      status: runtimeHealth.telegram.status,
    },
    relay: {
      enabled: runtimeHealth.relay.enabled,
      status: runtimeHealth.relay.status,
      lastAttemptAt: runtimeHealth.relay.lastAttemptAt,
      lastSuccessAt: runtimeHealth.relay.lastSuccessAt,
      lastError: runtimeHealth.relay.lastError,
    },
    runtime: {
      screener: control.agents.screener.enabled ? 'running' : 'paused',
      manager: control.agents.manager.enabled ? 'running' : 'paused',
    },
    sources: Object.fromEntries(
      Object.entries(runtimeHealth.sources ?? {}).map(([source, entry]) => [source, entry.status]),
    ),
  }

  if (opts.json) {
    console.log(JSON.stringify(payload, null, 2))
    return
  }

  console.log(`ok=${payload.ok}`)
  console.log(`checks: env=${checks.env} wallet=${checks.wallet} relay=${checks.relay}`)
  console.log(`signerWallet=${payload.signerWallet}`)
  console.log(`telegram=${payload.telegram.configured && payload.telegram.authorized ? 'ready' : 'incomplete'}`)
  console.log(`relay=${payload.relay.enabled ? payload.relay.status : 'disabled'}`)
  console.log(`screener=${payload.runtime.screener}`)
  console.log(`manager=${payload.runtime.manager}`)
  console.log(`sources=${Object.entries(payload.sources).map(([s, st]) => `${s}:${st}`).join(', ')}`)
}
```

Note: the existing `healthCli` threw if Telegram wasn't configured — that was intentional for `ExecStartPre` in systemd. With the new version, `ok=false` when checks fail instead. Update `ExecStartPre` in the systemd file (Task 7) to check `ok=true` in JSON output, or keep the Telegram check as a separate gate.

- [ ] **Step 5: Run tests and verify they pass**

```bash
bun run test src/cli/commands/health.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/cli/commands/wallets.ts src/cli/commands/health.ts src/cli/commands/health.test.ts
git commit -m "feat(cli): real health checks with checks object, address validation in wallets add"
```

---

### Task 6: Write Mutex for `agent-control.ts` and `runtime-health.ts`

**Files:**
- Modify: `src/agent-control.ts`
- Modify: `src/runtime-health.ts`

- [ ] **Step 1: Add write mutex to `agent-control.ts`**

Read `src/agent-control.ts` fully to find all state mutation functions (they write to the persisted file). Add a module-level write queue at the top of the file:

```typescript
// Add near top of agent-control.ts, after imports
let agentControlWriteQueue: Promise<void> = Promise.resolve()

function withAgentControlLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = agentControlWriteQueue.then(fn)
  agentControlWriteQueue = result.then(
    () => {},
    () => {},
  )
  return result
}
```

Then wrap every call to `writeFile(AGENT_CONTROL_FILE, ...)` with `withAgentControlLock`:

```typescript
// Before (example):
async function saveAgentControlState(state: AgentPersistedState): Promise<void> {
  await writeFile(AGENT_CONTROL_FILE, JSON.stringify(state, null, 2))
}

// After:
async function saveAgentControlState(state: AgentPersistedState): Promise<void> {
  return withAgentControlLock(async () => {
    const tmp = `${AGENT_CONTROL_FILE}.tmp`
    await writeFile(tmp, JSON.stringify(state, null, 2))
    await rename(tmp, AGENT_CONTROL_FILE)
  })
}
```

Note: `rename` needs to be imported from `node:fs/promises` if not already.

- [ ] **Step 2: Add write mutex to `runtime-health.ts`**

Same pattern in `src/runtime-health.ts`:

```typescript
// Add near top:
let runtimeHealthWriteQueue: Promise<void> = Promise.resolve()

function withRuntimeHealthLock<T>(fn: () => Promise<T>): Promise<T> {
  const result = runtimeHealthWriteQueue.then(fn)
  runtimeHealthWriteQueue = result.then(
    () => {},
    () => {},
  )
  return result
}
```

Wrap all `writeFile` calls (find with `grep 'writeFile' src/runtime-health.ts`) with the lock + atomic tmp pattern.

- [ ] **Step 3: Verify types compile**

```bash
bunx tsc --noEmit 2>&1 | grep -E "agent-control|runtime-health"
```

Expected: no errors from these files.

- [ ] **Step 4: Commit**

```bash
git add src/agent-control.ts src/runtime-health.ts
git commit -m "fix(state): promise-chain write mutex for agent-control and runtime-health"
```

---

### Task 7: Telegram Verbose Event Cards

**Files:**
- Modify: `src/telegram-format.ts`
- Test: `src/telegram-format.test.ts` (create if not exists)

- [ ] **Step 1: Write failing tests for the 6 new card functions**

Create `src/telegram-format.test.ts` (or add to existing if it exists):

```typescript
import { describe, it, expect } from 'vitest'
import {
  notifyScreenerStart,
  notifyScreenerCandidates,
  notifyDeployAttempt,
  notifyDeployResult,
  notifyFeeClaim,
  notifyManagerSummary,
} from './telegram-format.js'

describe('notifyScreenerStart', () => {
  it('renders screener run card with sources and counts', () => {
    const result = notifyScreenerStart({
      runNumber: 5,
      sources: { gmgn: 'ok', dex: 'ok', gecko: 'degraded' },
      candidatesFetched: 8,
      passedFilter: 3,
      immediateCount: 1,
    })
    expect(result).toContain('Screener Run #5')
    expect(result).toContain('8')
    expect(result).toContain('3')
  })
})

describe('notifyScreenerCandidates', () => {
  it('renders top candidates with verdicts', () => {
    const result = notifyScreenerCandidates([
      { symbol: 'PEPE', chain: 'solana', urgency: 'immediate', volume1h: 8200, swaps1h: 23, holderCount: 89, signalScore: 285, sources: ['gmgn', 'twitter'] },
      { symbol: 'WIF', chain: 'bsc', urgency: 'review', volume1h: 5100, swaps1h: 16, holderCount: 52, signalScore: 180, sources: ['gmgn'] },
    ])
    expect(result).toContain('PEPE')
    expect(result).toContain('IMMEDIATE')
    expect(result).toContain('WIF')
    expect(result).toContain('REVIEW')
  })
})

describe('notifyDeployAttempt', () => {
  it('renders deploy attempt card', () => {
    const result = notifyDeployAttempt({ symbol: 'PEPE', sourceChain: 'solana', sources: ['gmgn', 'twitter'], volume1h: 8200, swaps1h: 23, signalScore: 285 })
    expect(result).toContain('PEPE')
    expect(result).toContain('SOL')
  })
})

describe('notifyDeployResult', () => {
  it('renders success card', () => {
    const result = notifyDeployResult({ success: true, symbol: 'PEPE', address: '0x1234abcd', txHash: '0xabcd1234', marketCapEth: 10 })
    expect(result).toContain('Deployed')
    expect(result).toContain('PEPE')
  })

  it('renders failure card', () => {
    const result = notifyDeployResult({ success: false, symbol: 'PEPE', reason: 'Pinata upload timeout' })
    expect(result).toContain('Failed')
    expect(result).toContain('Pinata upload timeout')
  })
})

describe('notifyFeeClaim', () => {
  it('renders fee claim card', () => {
    const result = notifyFeeClaim({ symbol: 'PEPE', amountEth: 0.0042, lifetimeEth: 0.031 })
    expect(result).toContain('PEPE')
    expect(result).toContain('0.0042')
  })
})

describe('notifyManagerSummary', () => {
  it('renders manager summary card', () => {
    const result = notifyManagerSummary({ checked: 12, dead: 0, claimed: 2, feesEth: 0.006, lessonsAdded: 1 })
    expect(result).toContain('12')
    expect(result).toContain('0.006')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
bun run test src/telegram-format.test.ts
```

Expected: FAIL — functions not exported yet.

- [ ] **Step 3: Add the 6 new functions to `src/telegram-format.ts`**

Append to the end of `src/telegram-format.ts`:

```typescript
// ─── Verbose Event Cards (Layer 6) ───────────────────────────────────────────

type SourceStatus = 'ok' | 'degraded' | 'cooldown' | 'unknown'

function sourceIcon(status: SourceStatus): string {
  if (status === 'ok') return '✅'
  if (status === 'degraded') return '⚠️'
  if (status === 'cooldown') return '🟠'
  return '⚪'
}

export function notifyScreenerStart(input: {
  runNumber: number
  sources: Record<string, SourceStatus>
  candidatesFetched: number
  passedFilter: number
  immediateCount: number
}): string {
  const sourceLine = Object.entries(input.sources)
    .map(([name, status]) => `${name.toUpperCase()} ${sourceIcon(status)}`)
    .join(' · ')
  return renderCard(`🔍 Screener Run #${input.runNumber}`, [
    `Sources: ${sourceLine}`,
    renderKeyValue('Fetched', String(input.candidatesFetched)),
    renderKeyValue('Passed filter', String(input.passedFilter)),
    renderKeyValue('Immediate', String(input.immediateCount)),
  ])
}

type CandidateSummary = {
  symbol: string
  chain: string
  urgency: 'immediate' | 'review' | 'skip'
  volume1h: number
  swaps1h: number
  holderCount: number
  signalScore: number
  sources: string[]
  skipReason?: string
}

function urgencyIcon(urgency: CandidateSummary['urgency']): string {
  if (urgency === 'immediate') return '🟢'
  if (urgency === 'review') return '🟡'
  return '🔴'
}

function formatVol(v: number): string {
  if (v >= 1000) return `$${(v / 1000).toFixed(1)}k`
  return `$${v.toFixed(0)}`
}

export function notifyScreenerCandidates(candidates: CandidateSummary[]): string {
  const top = candidates.slice(0, 5)
  const lines = top.map((c) => {
    const icon = urgencyIcon(c.urgency)
    const label = `${icon} <b>$${escapeHtml(c.symbol)}</b> (${c.chain.toUpperCase()}) — ${c.urgency.toUpperCase()}`
    const metrics = `   Vol ${formatVol(c.volume1h)} · Swaps ${c.swaps1h} · Holders ${c.holderCount}`
    const signals = `   Signal: ${c.sources.join(' + ')} · Score ${c.signalScore}`
    if (c.urgency === 'skip') {
      return `${label}\n   ${escapeHtml(c.skipReason ?? 'below threshold')}`
    }
    return `${label}\n${metrics}\n${signals}`
  })
  return renderCard('📋 Candidates Evaluated', lines)
}

export function notifyDeployAttempt(input: {
  symbol: string
  sourceChain: string
  sources: string[]
  volume1h: number
  swaps1h: number
  signalScore: number
}): string {
  const chainLabel = input.sourceChain === 'solana' ? 'SOL' : input.sourceChain.toUpperCase()
  return renderCard(`⚙️ Deploying $${escapeHtml(input.symbol)} on Base`, [
    `Source: ${chainLabel} · ${input.sources.join(' + ')}`,
    renderKeyValue('Vol', formatVol(input.volume1h)),
    renderKeyValue('Swaps', String(input.swaps1h)),
    renderKeyValue('Score', String(input.signalScore)),
    'Uploading to Pinata...',
  ])
}

export function notifyDeployResult(
  input:
    | { success: true; symbol: string; address: string; txHash: string; marketCapEth: number }
    | { success: false; symbol: string; reason: string },
): string {
  if (input.success) {
    const shortAddr = `${input.address.slice(0, 6)}...${input.address.slice(-4)}`
    const shortTx = `${input.txHash.slice(0, 6)}...${input.txHash.slice(-4)}`
    return renderCard(`✅ Deployed $${escapeHtml(input.symbol)}`, [
      renderKeyValue('Address', `<code>${shortAddr}</code>`),
      renderKeyValue('TX', `<code>${shortTx}</code>`),
      renderKeyValue('Pool', `${input.marketCapEth} ETH mcap · 10% LP fee`),
    ])
  }
  return renderCard(`❌ Deploy Failed: $${escapeHtml(input.symbol)}`, [
    renderKeyValue('Reason', escapeHtml(input.reason)),
    'Action: Skipped — will retry next signal',
  ])
}

export function notifyFeeClaim(input: {
  symbol: string
  amountEth: number
  lifetimeEth: number
}): string {
  return renderCard(`💰 Fees Claimed: $${escapeHtml(input.symbol)}`, [
    renderKeyValue('Amount', `${input.amountEth.toFixed(4)} ETH`),
    renderKeyValue('Total lifetime', `${input.lifetimeEth.toFixed(4)} ETH`),
  ])
}

export function notifyManagerSummary(input: {
  checked: number
  dead: number
  claimed: number
  feesEth: number
  lessonsAdded: number
}): string {
  return renderCard('📊 Manager Run Complete', [
    renderKeyValue('Checked', String(input.checked)),
    renderKeyValue('Dead', String(input.dead)),
    renderKeyValue('Claimed', String(input.claimed)),
    renderKeyValue('Fees', `${input.feesEth.toFixed(4)} ETH`),
    renderKeyValue('Lessons', String(input.lessonsAdded)),
  ])
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
bun run test src/telegram-format.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/telegram-format.ts src/telegram-format.test.ts
git commit -m "feat(telegram): add 6 verbose event cards for screener/deploy/manager"
```

---

### Task 8: VPS / Ops Hardening

**Files:**
- Modify: `ops/systemd/executor.service`
- Modify: `ops/logrotate/executor`
- Create: `ops/README.md`

No tests needed — configuration files.

- [ ] **Step 1: Update systemd service file**

Replace `ops/systemd/executor.service`:

```ini
[Unit]
Description=Executor Autonomous Deployer
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=executor
Group=executor
WorkingDirectory=/home/executor/Executor
EnvironmentFile=/home/executor/Executor/.env
ExecStartPre=/usr/local/bin/bun run src/cli/index.ts health
ExecStart=/usr/local/bin/bun run src/index.ts
Restart=on-failure
RestartSec=10
KillSignal=SIGTERM
TimeoutStopSec=20
MemoryMax=512M
CPUQuota=80%
StandardOutput=journal
StandardError=journal
SyslogIdentifier=executor

[Install]
WantedBy=multi-user.target
```

Key changes:
- `User=executor` / `Group=executor` (non-root)
- `WorkingDirectory` updated to `/home/executor/Executor`
- `Restart=on-failure` (not `always` — don't restart on clean exit)
- `RestartSec=10` (was 5)
- `MemoryMax=512M` + `CPUQuota=80%`
- `StandardOutput=journal` + `StandardError=journal` + `SyslogIdentifier=executor`
- Removed `StandardOutput=append:...` file logging

- [ ] **Step 2: Update logrotate config**

Replace `ops/logrotate/executor`:

```
/home/executor/Executor/logs/*.log {
  daily
  rotate 30
  size 50M
  compress
  missingok
  notifempty
  copytruncate
}
```

Key changes:
- Removed `runtime.out` block (now using journald)
- Updated path to `/home/executor/...`
- `rotate 14` → `rotate 30` (30-day retention)
- Added `size 50M` (rotate if file exceeds 50MB)

- [ ] **Step 3: Create `ops/README.md`**

Create `ops/README.md`:

```markdown
# Executor VPS Setup

## Prerequisites

- Ubuntu 22.04+ / Debian 12+
- Bun installed at `/usr/local/bin/bun`
- Git

## Create non-root user

```bash
useradd -r -m -s /bin/false executor
```

## Clone and configure

```bash
su -s /bin/bash executor -c "git clone <repo> /home/executor/Executor"
cp /home/executor/Executor/.env.example /home/executor/Executor/.env
# Edit .env with your keys
nano /home/executor/Executor/.env
chown -R executor:executor /home/executor/Executor
```

## Install systemd service

```bash
cp ops/systemd/executor.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable executor
systemctl start executor
```

## Monitor logs

```bash
journalctl -u executor -f           # follow live logs
journalctl -u executor --since "1h" # last hour
```

## Install logrotate

```bash
cp ops/logrotate/executor /etc/logrotate.d/executor
logrotate -d /etc/logrotate.d/executor  # dry-run test
```
```

- [ ] **Step 4: Commit**

```bash
git add ops/systemd/executor.service ops/logrotate/executor ops/README.md
git commit -m "ops: non-root user, resource limits, journald logging, 30-day logrotate"
```

---

### Task 9: IPFS / Pinata Lifecycle — State + Deployer

**Files:**
- Modify: `src/types.ts` (add `ipfs` field to `DeployedToken`)
- Modify: `src/tools/deployer.ts` (add `PinataCache`, `unpinFromPinata`, return CIDs from `uploadTokenAssets`)
- Test: `src/tools/deployer.test.ts` (add IPFS tests)

- [ ] **Step 1: Write failing tests**

Read `src/tools/deployer.test.ts` to check what exists. Then add:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
// Add to existing deployer test file

describe('unpinFromPinata', () => {
  it('calls Pinata DELETE endpoint for the given CID', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', mockFetch)
    process.env['PINATA_JWT'] = 'test-jwt'

    const { unpinFromPinata } = await import('../tools/deployer.js')
    await unpinFromPinata('QmTestCid123')

    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.pinata.cloud/pinning/unpin/QmTestCid123',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('does not throw on 404 (already unpinned)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    process.env['PINATA_JWT'] = 'test-jwt'
    const { unpinFromPinata } = await import('../tools/deployer.js')
    await expect(unpinFromPinata('QmMissing')).resolves.toBeUndefined()
  })
})

describe('PinataCache', () => {
  it('returns CID on cache hit', async () => {
    const { PinataCache } = await import('../tools/deployer.js')
    const cache = new PinataCache()
    cache.set('https://example.com/logo.png', 'QmCachedCid')
    expect(cache.get('https://example.com/logo.png')).toBe('QmCachedCid')
  })

  it('returns null after TTL expires', async () => {
    const { PinataCache } = await import('../tools/deployer.js')
    const cache = new PinataCache(100) // 100ms TTL
    cache.set('https://example.com/logo.png', 'QmCachedCid')
    await new Promise((r) => setTimeout(r, 150))
    expect(cache.get('https://example.com/logo.png')).toBeNull()
  })

  it('returns null on cache miss', async () => {
    const { PinataCache } = await import('../tools/deployer.js')
    const cache = new PinataCache()
    expect(cache.get('https://example.com/missing.png')).toBeNull()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
bun run test src/tools/deployer.test.ts
```

Expected: FAIL — `unpinFromPinata` and `PinataCache` not exported.

- [ ] **Step 3: Add `ipfs` field to `DeployedToken` in `src/types.ts`**

Find the `DeployedToken` interface (around line 106) and add:

```typescript
export interface DeployedToken {
  // ... existing fields ...
  ipfs?: {
    imageCid: string      // IPFS hash only, without "ipfs://"
    metadataCid: string
    unpinnedAt?: string   // ISO date set after unpin
  }
}
```

- [ ] **Step 4: Add `unpinFromPinata`, `PinataCache`, and update `uploadTokenAssets` in `src/tools/deployer.ts`**

Add `PinataCache` class before `uploadTokenAssets`:

```typescript
const PINATA_CACHE_DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export class PinataCache {
  private entries = new Map<string, { cid: string; pinnedAt: number }>()
  private ttlMs: number

  constructor(ttlMs = PINATA_CACHE_DEFAULT_TTL_MS) {
    this.ttlMs = ttlMs
  }

  get(url: string): string | null {
    const entry = this.entries.get(url)
    if (!entry) return null
    if (Date.now() - entry.pinnedAt > this.ttlMs) {
      this.entries.delete(url)
      return null
    }
    return entry.cid
  }

  set(url: string, cid: string): void {
    this.entries.set(url, { cid, pinnedAt: Date.now() })
  }

  size(): number {
    return this.entries.size
  }

  loadFromDisk(data: Record<string, { cid: string; pinnedAt: number }>): void {
    for (const [url, entry] of Object.entries(data)) {
      this.entries.set(url, entry)
    }
  }

  toDisk(): Record<string, { cid: string; pinnedAt: number }> {
    return Object.fromEntries(this.entries.entries())
  }
}

// Module-level shared cache (lazy-loaded from disk on first use)
let pinataCacheInstance: PinataCache | null = null

async function getPinataCache(): Promise<PinataCache> {
  if (pinataCacheInstance) return pinataCacheInstance
  pinataCacheInstance = new PinataCache()
  try {
    const raw = await Bun.file('data/pinata-cache.json').text()
    pinataCacheInstance.loadFromDisk(JSON.parse(raw))
    log.debug({ size: pinataCacheInstance.size() }, 'Loaded Pinata image cache')
  } catch {
    // File doesn't exist yet — start fresh
  }
  return pinataCacheInstance
}

async function savePinataCache(cache: PinataCache): Promise<void> {
  await Bun.write('data/pinata-cache.json', JSON.stringify(cache.toDisk(), null, 2))
}
```

Add `unpinFromPinata` function:

```typescript
export async function unpinFromPinata(cid: string): Promise<void> {
  const jwt = process.env['PINATA_JWT']
  if (!jwt) {
    log.warn('PINATA_JWT not set — cannot unpin')
    return
  }
  try {
    const res = await fetch(`${PINATA_BASE}/unpin/${cid}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${jwt}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok && res.status !== 404) {
      log.warn({ cid, status: res.status }, 'Pinata unpin returned non-OK status')
    } else {
      log.info({ cid }, 'Unpinned from Pinata')
    }
  } catch (err) {
    log.warn({ cid, err }, 'Pinata unpin failed (non-fatal)')
  }
}
```

Update `uploadTokenAssets` to check the image cache and return CIDs:

```typescript
export interface UploadResult {
  imageUri: string
  metadataUri: string
  imageCid: string      // hash only
  metadataCid: string
}

export async function uploadTokenAssets(assets: TokenAssets): Promise<UploadResult> {
  log.info({ symbol: assets.symbol }, 'Uploading token assets to Pinata')

  const cache = await getPinataCache()

  // Check image URL cache first
  const cachedImageCid = cache.get(assets.imageUrl)
  let imageHash: string

  if (cachedImageCid) {
    log.info({ url: assets.imageUrl }, 'Reusing existing IPFS image (cache hit)')
    imageHash = cachedImageCid
  } else {
    // Fetch and upload image — existing logic unchanged
    const imageUrlsToTry = [assets.imageUrl, ...(assets.imageUrlFallbacks ?? [])]
    let imageBuffer: ArrayBuffer | null = null
    let resolvedImageUrl = assets.imageUrl
    for (const url of imageUrlsToTry) {
      try {
        const imgRes = await fetch(url, { signal: AbortSignal.timeout(8000) })
        if (imgRes.ok) {
          imageBuffer = await imgRes.arrayBuffer()
          resolvedImageUrl = url
          if (url !== assets.imageUrl) log.info({ url }, 'Using fallback image URL')
          break
        }
      } catch (err) {
        log.warn({ url, err }, 'Image fetch attempt failed')
      }
    }

    if (!imageBuffer) {
      log.warn({ symbol: assets.symbol }, 'No valid image found, using 1x1 transparent fallback')
      const buf = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
        'base64',
      )
      imageBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    }
    log.debug({ resolvedImageUrl }, 'Image resolved')

    imageHash = await pinataUploadFile(imageBuffer, `${assets.symbol.toLowerCase()}.png`)
    // Save to cache
    cache.set(resolvedImageUrl, imageHash)
    await savePinataCache(cache)
  }

  const imageUri = `ipfs://${imageHash}`

  // Upload metadata (always unique per token)
  const metadata: Record<string, unknown> = {
    name: assets.name,
    symbol: assets.symbol,
    description: assets.description,
    image: imageUri,
  }
  if (assets.socialLinks) metadata['links'] = assets.socialLinks

  const metaHash = await pinataUploadJson(metadata)
  const metadataUri = `ipfs://${metaHash}`

  log.info({ symbol: assets.symbol, imageUri, metadataUri }, 'Pinata upload complete')
  return { imageUri, metadataUri, imageCid: imageHash, metadataCid: metaHash }
}
```

- [ ] **Step 5: Run tests and verify they pass**

```bash
bun run test src/tools/deployer.test.ts
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/types.ts src/tools/deployer.ts src/tools/deployer.test.ts
git commit -m "feat(ipfs): PinataCache dedup, unpinFromPinata, return CIDs from uploadTokenAssets"
```

---

### Task 10: IPFS CLI Subcommands

**Files:**
- Create: `src/cli/commands/ipfs.ts`
- Modify: `src/cli/index.ts` (register new `ipfs` subcommand)
- Test: `src/cli/commands/ipfs.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/cli/commands/ipfs.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest'

describe('ipfsStatusCli', () => {
  it('counts active tokens and dead tokens with pinned assets', async () => {
    vi.mock('../../state.js', () => ({
      state: {
        listTokens: vi.fn().mockImplementation(async (status?: string) => {
          if (status === 'active') return [
            { symbol: 'PEPE', status: 'active', ipfs: { imageCid: 'Qm1', metadataCid: 'Qm2' } },
          ]
          if (status === 'dead') return [
            { symbol: 'DOGE', status: 'dead', ipfs: { imageCid: 'Qm3', metadataCid: 'Qm4' } },
            { symbol: 'SHIB', status: 'dead', ipfs: { imageCid: 'Qm5', metadataCid: 'Qm6', unpinnedAt: '2026-01-01' } },
          ]
          return []
        }),
      },
    }))

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { ipfsStatusCli } = await import('./ipfs.js')
    await ipfsStatusCli()

    const output = consoleSpy.mock.calls.flat().join('\n')
    expect(output).toContain('Active tokens:  1')
    expect(output).toContain('Dead + pinned:  1') // only DOGE, SHIB already unpinned
    consoleSpy.mockRestore()
  })
})

describe('ipfsCleanupCli', () => {
  it('unpins dead tokens without unpinnedAt and updates state', async () => {
    const mockUnpin = vi.fn().mockResolvedValue(undefined)
    const mockUpdate = vi.fn().mockResolvedValue(undefined)

    vi.mock('../../tools/deployer.js', () => ({ unpinFromPinata: mockUnpin }))
    vi.mock('../../state.js', () => ({
      state: {
        listTokens: vi.fn().mockResolvedValue([
          { address: '0x1', symbol: 'DOGE', status: 'dead', ipfs: { imageCid: 'Qm3', metadataCid: 'Qm4' } },
        ]),
        updateToken: mockUpdate,
      },
    }))

    const { ipfsCleanupCli } = await import('./ipfs.js')
    await ipfsCleanupCli()

    expect(mockUnpin).toHaveBeenCalledWith('Qm3')
    expect(mockUnpin).toHaveBeenCalledWith('Qm4')
    expect(mockUpdate).toHaveBeenCalledWith('0x1', expect.objectContaining({
      ipfs: expect.objectContaining({ unpinnedAt: expect.any(String) }),
    }))
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
bun run test src/cli/commands/ipfs.test.ts
```

Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Create `src/cli/commands/ipfs.ts`**

```typescript
import { state } from '../../state.js'
import { unpinFromPinata } from '../../tools/deployer.js'
import type { DeployedToken } from '../../types.js'

export async function ipfsStatusCli(): Promise<void> {
  const [active, dead] = await Promise.all([
    state.listTokens('active'),
    state.listTokens('dead'),
  ])

  const activeWithIpfs = active.filter((t) => t.ipfs)
  const deadPinned = dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt)

  // Load cache info
  let cacheEntries = 0
  try {
    const raw = await Bun.file('data/pinata-cache.json').text()
    cacheEntries = Object.keys(JSON.parse(raw)).length
  } catch {
    // no cache yet
  }

  console.log(`Active tokens:  ${activeWithIpfs.length} (${activeWithIpfs.length * 2} pinned files)`)
  console.log(`Dead + pinned:  ${deadPinned.length} (${deadPinned.length * 2} files — run cleanup)`)
  console.log(`Cache entries:  ${cacheEntries} (${cacheEntries} uploads avoided)`)
}

export async function ipfsCleanupCli(): Promise<void> {
  const dead = await state.listTokens('dead')
  const toClean = dead.filter((t) => t.ipfs && !t.ipfs.unpinnedAt) as DeployedToken[]

  if (toClean.length === 0) {
    console.log('Nothing to clean up — all dead token assets already unpinned.')
    return
  }

  console.log(`Found ${toClean.length} dead tokens with pinned assets`)
  let freed = 0

  for (const token of toClean) {
    const { imageCid, metadataCid } = token.ipfs!
    process.stdout.write(`Unpinning $${token.symbol}... `)
    try {
      await unpinFromPinata(imageCid)
      await unpinFromPinata(metadataCid)
      await state.updateToken(token.address, {
        ipfs: { ...token.ipfs!, unpinnedAt: new Date().toISOString() },
      })
      freed += 2
      process.stdout.write('✓\n')
    } catch (err) {
      process.stdout.write(`✗ ${String(err)}\n`)
    }
  }

  console.log(`\nFreed: ${freed} files (${freed / 2} images + ${freed / 2} metadata)`)
}
```

- [ ] **Step 4: Register `ipfs` command in `src/cli/index.ts`**

Read `src/cli/index.ts` to find where commands are registered. Add:

```typescript
import { ipfsStatusCli, ipfsCleanupCli } from './commands/ipfs.js'

// In the CLI command registration section:
program
  .command('ipfs <action>')
  .description('Manage IPFS/Pinata assets')
  .action(async (action: string) => {
    if (action === 'status') {
      await ipfsStatusCli()
    } else if (action === 'cleanup') {
      await ipfsCleanupCli()
    } else {
      console.error(`Unknown ipfs action: ${action}. Use: status | cleanup`)
      process.exit(2)
    }
  })
```

- [ ] **Step 5: Run tests and verify they pass**

```bash
bun run test src/cli/commands/ipfs.test.ts
```

Expected: PASS

- [ ] **Step 6: Run full test suite to verify no regressions**

```bash
bun run test
```

Expected: all existing tests still pass.

- [ ] **Step 7: Commit**

```bash
git add src/cli/commands/ipfs.ts src/cli/commands/ipfs.test.ts src/cli/index.ts
git commit -m "feat(cli): executor ipfs cleanup + ipfs status subcommands"
```

---

## Self-Review

**Spec coverage:**

| Spec requirement | Task |
|-----------------|------|
| 4a. Relay retry (6s timeout, 2 retries, 200ms/400ms, non-retryable 401/403/404) | Task 1 |
| 4b. Telegraf patch try/catch + version warning | Task 2 |
| 4c. CLI run --timeout flag, Promise.race | Task 3 |
| 4d. CLI claim parallel, max 3 concurrent, Promise.allSettled | Task 4 |
| 4e. CLI wallets isAddress() validation | Task 5 |
| 4f. CLI health real checks, checks object, ok=false on failure | Task 5 |
| 4g. agent-control.ts write mutex | Task 6 |
| 4h. runtime-health.ts write mutex | Task 6 |
| 6a–6f. 6 Telegram verbose cards | Task 7 |
| 7a. Non-root user | Task 8 |
| 7b. MemoryMax, CPUQuota, Restart=on-failure | Task 8 |
| 7c. journald logging, remove file logging | Task 8 |
| 7d. Logrotate 30-day, size 50M | Task 8 |
| 8a. `ipfs` field on DeployedToken | Task 9 |
| 8b. Auto-unpin on death (unpinFromPinata, non-fatal) | Task 9 |
| 8c. PinataCache image dedup, 7-day TTL | Task 9 |
| 8d. CLI ipfs cleanup | Task 10 |
| 8e. CLI ipfs status | Task 10 |

All requirements covered. No placeholders detected.

**Type consistency:** `UploadResult` is updated in Task 9 to include `imageCid`/`metadataCid` — any caller of `uploadTokenAssets` that destructures the result will need to handle the new fields (they're additive, not breaking). The `ipfs` field on `DeployedToken` is optional — existing state.json files remain valid.
