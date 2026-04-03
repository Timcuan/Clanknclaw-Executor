# Cloudflare Relay Implementation Plan
> Canonical relay implementation plan as of 2026-03-30.
>
> This document replaces the earlier Vercel relay exploration and is the only active relay implementation plan in this repo.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate a Cloudflare Worker relay as a lane-aware intelligence plane while keeping Executor on the VPS as the execution plane.

**Architecture:** Add a relay-first intake path to Executor, extract only runtime-agnostic relay contracts and candidate primitives needed for solid integration, keep the Worker stateless, and preserve local discovery as a per-lane fallback. The Worker is a separate small service; this repo implements the VPS consumer side and shared contract pieces.

**Tech Stack:** TypeScript, Bun, Vitest, Zod, existing Executor runtime, Cloudflare Workers, Wrangler, authenticated HTTP JSON relay.

---

## File Map

### Create
- `src/relay-client.ts`
- `src/relay-client.test.ts`
- `src/relay-contract.ts`
- `src/relay-contract.test.ts`
- `docs/superpowers/specs/2026-03-30-cloudflare-relay-design.md`
- `docs/superpowers/plans/2026-03-30-cloudflare-relay-plan.md`

### Modify
- `src/tools/handlers/intel.ts`
- `src/agents/screener.ts`
- `src/runtime-health.ts`
- `src/tools/definitions.ts`
- `src/cli/commands/health.ts`
- `src/cli/commands/health.test.ts`
- `src/tools/executor-runtime.test.ts`
- `README.md`
- `docs/VPS_DEPLOYMENT.md`
- `.env.example`

### External Project (not in this repo)
- `cloudflare-relay/src/index.ts`
- `cloudflare-relay/src/sources/gmgn.ts`
- `cloudflare-relay/src/sources/dexscreener.ts`
- `cloudflare-relay/src/sources/gecko.ts`
- `cloudflare-relay/src/ranking.ts`
- `cloudflare-relay/src/schema.ts`
- `cloudflare-relay/wrangler.jsonc`

---

### Task 1: Define the Relay Contract

**Files:**
- Create: `src/relay-contract.ts`
- Create: `src/relay-contract.test.ts`

- [ ] **Step 1: Write failing tests for the relay contract**

Cover:
- valid multi-lane payload parses
- stale payload is rejected by helper logic
- malformed lane entries fail schema validation
- `sourceHealth` shape is preserved
- `laneHealth` shape is preserved

- [ ] **Step 2: Run the contract tests and confirm failure**

Run:
```bash
bun run test src/relay-contract.test.ts
```

Expected:
- FAIL because the contract module does not exist yet

- [ ] **Step 3: Implement the contract**

Add:
- relay response Zod schema
- lane schemas for:
  - `baseSignals`
  - `crosschainTrending1h`
  - `copycatMirrorCandidates`
- freshness helper
- normalized export surface for Worker and VPS client use

Keep this file dependency-free except for TypeScript and Zod.

- [ ] **Step 4: Re-run contract tests**

Run:
```bash
bun run test src/relay-contract.test.ts
```

Expected:
- PASS

- [ ] **Step 5: Commit**

```bash
git add src/relay-contract.ts src/relay-contract.test.ts
git commit -m "feat: add cloudflare relay contract"
```

---

### Task 2: Implement the VPS Relay Client

**Files:**
- Create: `src/relay-client.ts`
- Create: `src/relay-client.test.ts`

- [ ] **Step 1: Write failing relay client tests**

Cover:
- successful fetch with auth header
- timeout handling
- stale payload rejection
- non-200 responses
- disabled relay mode
- partial-lane degradation accepted when the envelope is valid

- [ ] **Step 2: Run relay client tests**

Run:
```bash
bun run test src/relay-client.test.ts
```

Expected:
- FAIL because the client module does not exist yet

- [ ] **Step 3: Implement the relay client**

Add:
- `fetchRelayShortlist()`
- `isRelayEnabled()`
- header auth via `EXECUTOR_RELAY_KEY`
- timeout support via `EXECUTOR_RELAY_TIMEOUT_MS`
- schema validation through `src/relay-contract.ts`

- [ ] **Step 4: Re-run relay client tests**

Run:
```bash
bun run test src/relay-client.test.ts
```

Expected:
- PASS

- [ ] **Step 5: Commit**

```bash
git add src/relay-client.ts src/relay-client.test.ts
git commit -m "feat: add cloudflare relay client"
```

---

### Task 3: Integrate Relay-First Intake Into Screener Tools

**Files:**
- Modify: `src/tools/handlers/intel.ts`
- Modify: `src/tools/executor-runtime.test.ts`

- [ ] **Step 1: Add failing runtime tests**

Cover:
- `crosschainTrending1h` used when healthy
- `baseSignals` can be consumed independently from cross-chain lane
- local candidate board used when relay fails
- local per-lane fallback is preserved when one relay lane is degraded

- [ ] **Step 2: Run runtime tests**

Run:
```bash
bun run test src/tools/executor-runtime.test.ts
```

Expected:
- FAIL for missing relay-first behavior

- [ ] **Step 3: Implement relay-first intake**

In `src/tools/handlers/intel.ts`:
- call relay first
- if fresh and valid, use the correct lane for each intake path
- if relay fails, stale, or disabled, continue with existing local discovery path
- if only one lane is degraded, keep healthy lanes and fallback locally only for the broken lane
- preserve the current result shaping for the agent

- [ ] **Step 4: Re-run runtime tests**

Run:
```bash
bun run test src/tools/executor-runtime.test.ts
```

Expected:
- PASS

- [ ] **Step 5: Commit**

```bash
git add src/tools/handlers/intel.ts src/tools/executor-runtime.test.ts
git commit -m "feat: use cloudflare relay before local cross-chain discovery"
```

---

### Task 4: Surface Relay Health Separately

**Files:**
- Modify: `src/runtime-health.ts`
- Modify: `src/cli/commands/health.ts`
- Modify: `src/cli/commands/health.test.ts`

- [ ] **Step 1: Add failing tests for relay health**

Cover:
- healthy relay status
- stale relay status
- timeout/error relay status
- per-lane health visibility
- health command output includes relay without mutating existing source-health schema

- [ ] **Step 2: Run health tests**

Run:
```bash
bun run test src/cli/commands/health.test.ts
```

Expected:
- FAIL until relay health is exposed

- [ ] **Step 3: Implement relay health tracking**

Track:
- enabled
- last attempt
- last success
- last error
- freshness state
- lane health

Keep it distinct from per-source health.

- [ ] **Step 4: Re-run health tests**

Run:
```bash
bun run test src/cli/commands/health.test.ts
```

Expected:
- PASS

- [ ] **Step 5: Commit**

```bash
git add src/runtime-health.ts src/cli/commands/health.ts src/cli/commands/health.test.ts
git commit -m "feat: expose cloudflare relay health"
```

---

### Task 5: Update Screener Availability Rules

**Files:**
- Modify: `src/agents/screener.ts`
- Modify: `src/agents/screener.test.ts`

- [ ] **Step 1: Add failing screener tests**

Cover:
- screener treats healthy relay as a valid cross-chain path
- screener still skips when relay and local discovery are both unavailable
- screener still functions when GMGN is blocked locally but relay is healthy

- [ ] **Step 2: Run screener tests**

Run:
```bash
bun run test src/agents/screener.test.ts
```

Expected:
- FAIL until the screener gate recognizes relay health

- [ ] **Step 3: Implement minimal screener gate change**

Do:
- treat relay availability as a valid discovery path
- tolerate partial-lane degradation without treating the whole relay as dead

Do not:
- rewrite prompt logic
- alter deploy heuristics

- [ ] **Step 4: Re-run screener tests**

Run:
```bash
bun run test src/agents/screener.test.ts
```

Expected:
- PASS

- [ ] **Step 5: Commit**

```bash
git add src/agents/screener.ts src/agents/screener.test.ts
git commit -m "feat: allow screener cycles to depend on relay health"
```

---

### Task 6: Document Operator Configuration

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `docs/VPS_DEPLOYMENT.md`
- Modify: `src/tools/definitions.ts`

- [ ] **Step 1: Define relay env variables**

Document:
- `EXECUTOR_RELAY_URL`
- `EXECUTOR_RELAY_KEY`
- `EXECUTOR_RELAY_TIMEOUT_MS`
- `EXECUTOR_RELAY_ENABLED`

- [ ] **Step 2: Update docs**

Document clearly:
- Cloudflare Worker is relay plane only
- VPS remains scheduler and executor
- local discovery still exists as fallback
- GMGN is opportunistic in the relay

- [ ] **Step 3: Verify docs consistency**

Check:
- no docs claim Cloudflare hosts deploy signing
- no docs imply Workers are the primary scheduler

- [ ] **Step 4: Commit**

```bash
git add .env.example README.md docs/VPS_DEPLOYMENT.md src/tools/definitions.ts
git commit -m "docs: describe cloudflare relay integration"
```

---

### Task 7: Prepare the External Cloudflare Worker Project

**Files:**
- External project only

- [ ] **Step 1: Create a small Worker project**

Use:
- `wrangler.jsonc`
- `src/index.ts`
- no Bun-specific runtime assumptions

- [ ] **Step 2: Implement only necessary sources**

Start with:
- Dexscreener
- GeckoTerminal

Add GMGN as best-effort only after the relay path is stable.

- [ ] **Step 3: Implement auth and schema response**

Use:
- `x-executor-relay-key`
- shared response contract matching `src/relay-contract.ts`

- [ ] **Step 4: Keep Worker small**

Do not import:
- Telegram logic
- deployer
- state manager
- wallet code
- Clanker SDK

- [ ] **Step 5: Validate Worker config**

Run in the Worker project:
```bash
wrangler check
wrangler types
```

Expected:
- PASS

---

### Task 8: Full Verification

**Files:**
- Verify only

- [ ] **Step 1: Run targeted tests**

Run:
```bash
bun run test src/relay-contract.test.ts src/relay-client.test.ts src/tools/executor-runtime.test.ts src/agents/screener.test.ts src/cli/commands/health.test.ts
```

Expected:
- PASS

- [ ] **Step 2: Run full test suite**

Run:
```bash
bun run test
```

Expected:
- PASS

- [ ] **Step 3: Run typecheck**

Run:
```bash
bun run typecheck
```

Expected:
- PASS

- [ ] **Step 4: Record VPS smoke checks**

Prepare these commands:
```bash
ssh -p 2222 timcmadeit@65.108.144.95 'cd ~/executor && ~/.bun/bin/bun ./src/cli/index.ts health'
ssh -p 2222 timcmadeit@65.108.144.95 'tail -n 80 ~/.pm2/logs/executor-out.log'
```

- [ ] **Step 5: Commit**

```bash
git add .
git commit -m "test: verify cloudflare relay integration"
```

---

## Scope Guardrails

- Do not move deploy execution to Cloudflare.
- Do not port the whole candidate board to the Worker.
- Do not add KV, D1, or Durable Objects in phase 1.
- Do not make GMGN a hard dependency for the relay.
- Do not remove local fallback discovery.

---

## Expected Outcome

After this plan is implemented:
- the VPS can consume a Cloudflare-hosted relay shortlist
- relay integration is schema-validated and health-aware
- Cloudflare handles intelligence fetch/rank work
- the VPS remains safe and authoritative for execution
- the system degrades cleanly when relay or GMGN is unavailable
