# Executor Cloudflare Relay
> Canonical relay design as of 2026-03-30.
>
> This document replaces the earlier Vercel relay exploration and is the only active relay design in this repo.

**Design Spec** · 2026-03-30

---

## 1. Goal

Move market-intelligence collection out of the production VPS into a separate relay plane that is cheap, stateless, lane-aware, and operationally simple.

The design target is:
- `VPS` remains the execution plane.
- `Cloudflare Worker` becomes the relay plane.
- `VPS` pulls a lane-aware intelligence payload from the relay at the start of each screener cycle.
- local discovery remains available as a fallback.

This design must be effective on `Cloudflare Workers Free`, not just on a paid Cloudflare configuration.

---

## 2. Why Cloudflare Is Better Than Vercel Free For This Use Case

### What the repo needs

Executor does **not** need a hosted daemon outside the VPS.

It needs:
- a low-latency HTTP endpoint
- cheap on-demand execution
- isolated upstream egress for market intelligence
- a place to run fetch/normalize/rank without exposing signer or Telegram secrets
- a payload shape that keeps `Base`, `cross-chain`, and `copycat` lanes separate

### Why Vercel Free was only a partial fit

Vercel Free can host a stateless API, but its cron model is not useful for a 5-minute screener loop. That forces the VPS to remain the scheduler anyway.

### Why Cloudflare fits better

Cloudflare Workers are a better relay target because:
- Workers are naturally optimized for stateless HTTP APIs.
- Free plan limits are acceptable for a single VPS polling a relay endpoint.
- there is no need to introduce Vercel-specific storage or scheduling patterns in phase 1.
- auth, JSON response shaping, and small compute orchestration are a good fit for Workers.

### Important reality check

Cloudflare is **not** guaranteed to solve GMGN reachability.

If GMGN blocks Cloudflare egress too, the relay must still return a useful shortlist based on Dexscreener and GeckoTerminal. Therefore the relay must be source-agnostic and treat GMGN as opportunistic.

---

## 3. Current Repository Audit

### What is already good

- The execution plane is clear in [src/index.ts](/Users/aaa/Projects/Executor/src/index.ts): scheduler, Telegram, manager, screener.
- Cross-chain ranking logic is mostly centralized in [src/tools/candidate-board.ts](/Users/aaa/Projects/Executor/src/tools/candidate-board.ts).
- Intake for screener-facing candidate data is centralized in [src/tools/handlers/intel.ts](/Users/aaa/Projects/Executor/src/tools/handlers/intel.ts).
- Runtime health already has a home in [src/runtime-health.ts](/Users/aaa/Projects/Executor/src/runtime-health.ts).
- The recently added relay file path for GMGN proves the system can consume external intelligence artifacts.

### What is not yet good enough

- Candidate logic is still too coupled to the local runtime and local upstream fetch path.
- The previous relay path was too narrow and source-specific because it depended on a local file snapshot instead of a real relay plane.
- There is no platform-neutral relay response contract yet for lane-specific screener consumption.
- There is no dedicated relay client module on the VPS side.
- Health reporting does not yet separate `relay health`, `lane health`, and `source health`.

### Refactor conclusion

Yes, some refactor is necessary.

But the correct refactor is **targeted extraction**, not a large port of Executor into Cloudflare.

We should extract:
- relay response schema
- candidate normalization primitives
- ranking primitives that do not depend on Node/Bun/Telegram/Clanker/wallet logic

We should **not** extract:
- deploy logic
- Telegram
- state manager
- agent orchestration
- wallet handling

---

## 4. Hard Constraints

### Cloudflare Workers Free Constraints

From official Cloudflare docs:
- `100,000` requests/day
- `10 ms` CPU time per HTTP request on Free
- `50` subrequests per invocation on Free
- `3 MB` Worker size on Free
- `5` cron triggers per account on Free

These limits are acceptable **only if** the relay stays small, stateless, and network-bound rather than CPU-heavy.

### Executor Constraints

- `OUR_WALLET` and deploy signer never leave the VPS.
- Telegram remains on the VPS.
- authoritative deploy state remains local.
- relay integration must degrade cleanly.
- all relay payloads must be schema-validated before use.

---

## 5. Recommended Architecture

### 5.1 Plane Separation

#### Execution Plane: VPS

Responsibilities:
- scheduler
- screener and manager loops
- deploy execution
- signer and reward authority
- Telegram operator interface
- local state and lessons
- local fallback market discovery

#### Relay Plane: Cloudflare Worker

Responsibilities:
- authenticated HTTP endpoint
- source fetch orchestration
- lane-specific normalization
- candidate dedupe
- lightweight ranking
- short-lived response payload
- lane health reporting

This relay is stateless in phase 1.

### 5.2 Data Flow

```text
VPS screener cycle starts
  -> call Cloudflare relay endpoint
  -> validate auth/status/schema/TTL
  -> if valid: consume lane-specific payload
  -> if a lane is degraded: keep healthy lanes, fallback locally only for the degraded lane
  -> if relay is unavailable: use local fallback discovery
  -> continue existing deploy decision flow
```

---

## 6. Relay Contract

The relay contract must be a **lane-aware intelligence contract**, not a raw dump and not a single generic shortlist.

### 6.1 Response Shape

```json
{
  "version": 1,
  "generatedAt": 1711785600000,
  "expiresAt": 1711785900000,
  "collector": "cloudflare-relay",
  "laneHealth": {
    "baseSignals": "healthy",
    "crosschainTrending1h": "healthy",
    "copycatMirrorCandidates": "degraded"
  },
  "sourceHealth": {
    "gmgn": "degraded",
    "dexscreener": "healthy",
    "geckoterminal": "healthy",
    "twitter": "idle"
  },
  "baseSignals": [
    {
      "chain": "base",
      "address": "token-address",
      "symbol": "TOKEN",
      "name": "Token",
      "factory": "bankr",
      "isNewPair": true,
      "pairAgeMinutes": 3,
      "hasVolumeBurst": true,
      "smartWalletIn": true,
      "smartWalletMatches": ["wallet-a"],
      "xSignalSource": "bankr",
      "signalTimestamp": 1711785600000
    }
  ],
  "crosschainTrending1h": [
    {
      "chain": "solana",
      "address": "token-address",
      "symbol": "TOKEN",
      "name": "Token",
      "volume1h": 12000,
      "swaps1h": 34,
      "holderCount": 120,
      "marketCap": 180000,
      "priceChange1h": 0,
      "source": "geckoterminal",
      "originEvidence": ["gmgn", "geckoterminal"],
      "signalTimestamp": 1711785600000
    }
  ],
  "copycatMirrorCandidates": [
    {
      "chain": "solana",
      "address": "token-address",
      "symbol": "TOKEN",
      "name": "Token",
      "sourceImageUrl": "https://...",
      "exactMirrorReady": true
    }
  ]
}
```

### 6.2 Contract Rules

- `expiresAt` must be short. Recommended: `5 minutes`.
- response must be small enough to stay comfortably under Worker response and log overhead.
- `originEvidence` must preserve source proof where applicable.
- `sourceHealth` must be per-source, not just overall relay status.
- `laneHealth` must be separate from `sourceHealth`.
- the VPS consumer must support partial-lane degradation.
- the VPS consumer must reject:
  - bad auth
  - invalid schema
  - stale payload
  - structurally invalid lanes

---

## 7. Relay Source Strategy

### 7.1 GMGN

GMGN is opportunistic.

The Worker should:
- try GMGN
- never fail the entire response only because GMGN failed
- report `gmgn=degraded` when blocked or malformed

### 7.2 Dexscreener and GeckoTerminal

These are first-class sources for the relay.

If GMGN fails, the relay still returns a useful shortlist using these sources.

### 7.3 X Signals

Do **not** move broad social ingestion to Cloudflare in phase 1.

Reason:
- it adds more subrequests
- it increases response variability and auth surface
- it is not necessary to solve the current VPS bottleneck

If X is used in relay, it should be restricted to the narrow Base lanes:
- `bankr`
- `clanker`

### 7.4 Base Signals

The relay must be able to represent deterministic Base signals:
- new pair
- volume burst
- smart wallet in
- bankr/clanker tagged X signal

These belong in `baseSignals`, not in a mixed shortlist.

### 7.5 Copycat Sources

Copycat should be a separate lane.

The relay should expose `copycatMirrorCandidates` only when exact mirror readiness is known.

---

## 8. Why We Should Not Use KV, D1, or Durable Objects Yet

### KV

Workers KV is eventually consistent and better for cached reads than for fresh authoritative snapshots. This is not ideal for a single-consumer screener path that already has a live scheduler on the VPS.

### D1

D1 is useful if we need queryable history, analytics, or relational joins. We do not need that for phase 1.

### Durable Objects

Durable Objects are the right answer if we later need:
- single-writer consistency
- relay coordination
- a durable last-known-good snapshot with strict ordering

We do not need them yet.

### Decision

Phase 1 uses **stateless HTTP only**, but the contract must already be lane-aware.

Add persistence only if a concrete operational need appears.

---

## 9. Security Model

### 9.1 Auth

Use a shared secret:
- request header: `x-executor-relay-key`
- Worker secret: `EXECUTOR_RELAY_KEY`
- VPS env: `EXECUTOR_RELAY_KEY`

### 9.2 Trust Boundary

The Worker never sees:
- private key
- `OUR_WALLET`
- Telegram credentials
- deploy authority

The Worker only performs read-side intelligence work.

### 9.3 Validation on VPS

The VPS must validate:
- HTTP status
- relay auth success
- schema
- TTL freshness
- candidate array shape

If any validation fails, it must fall back locally.

---

## 10. Refactor Strategy

### 10.1 What To Extract

Extract small runtime-agnostic modules:
- shortlist response schema
- candidate normalization schema
- ranking primitives

These modules should be shared or portable between:
- Executor VPS
- Cloudflare relay Worker

### 10.2 What Not To Extract

Do not try to reuse:
- `candidate-board` whole file
- Telegram
- state manager
- deployer
- wallet logic
- agent loop

Those are execution-plane concerns and create unnecessary coupling.

### 10.3 Repository Boundary Recommendation

Best practice:
- keep Cloudflare Worker in a separate small project
- keep Executor as the VPS runtime repo
- share only schema/primitives if necessary

This avoids:
- bloated Worker bundles
- leaking Bun/Node assumptions into Worker code
- accidental coupling to deploy/runtime internals

---

## 11. Failure Modes

### 11.1 Relay Timeout

Behavior:
- mark relay degraded
- continue with local candidate board

### 11.2 Relay Returns Empty But Healthy

Behavior:
- accept empty as valid low-signal result
- optional local fallback only if operator policy says to compensate for low-signal periods

### 11.3 GMGN Blocked On Cloudflare

Behavior:
- `sourceHealth.gmgn = degraded`
- response still returns Dex/Gecko-based shortlist

### 11.4 Cloudflare Outage Or Route Failure

Behavior:
- VPS continues operating locally
- no deploy plane outage

---

## 12. Final Recommendation

The best Cloudflare integration is:

- `Cloudflare Worker` as a stateless relay API
- `VPS` as the only execution plane
- targeted refactor to extract schemas and ranking primitives
- no KV, D1, DO, or cron in phase 1
- GMGN treated as opportunistic, never mandatory

This is the most solid design because it improves reliability and separation of concerns without creating a second heavy runtime.
