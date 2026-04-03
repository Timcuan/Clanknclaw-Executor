# Executor Base Revamp
> Canonical screener redesign as of 2026-03-30.
>
> This design replaces the previous broad heuristic candidate method for Base and copycat discovery.

**Design Spec** · 2026-03-30

---

## 1. Goal

Revamp token discovery so Executor catches the exact token profiles the operator wants, with far less agent interpretation.

The new target behavior is:
- `Base` uses only deterministic signals:
  - new pair
  - volume burst
  - smart wallet in
  - X fetch with `bankr` and `clanker` tagged lanes
- `Base` factories are treated equally:
  - `bankr`
  - `clanker`
  - `zora`
  - `doppler`
  - `virtual`
- non-Base chains use only `top trending 1h` by volume
- copycat becomes exact mirror mode, including source image reuse
- agent loops consume pre-scored backend candidates instead of inventing their own thesis

---

## 2. Problem Statement

The current screener is too broad for the operator's intent.

Current issues:
- Base discovery still mixes generic social signals, profile feeds, and broad scoring.
- The agent still has too much room to interpret weak signals.
- Cross-chain logic is mixed into the same board-building path as Base logic.
- Copycat is still heuristic and can drift from the exact source token.
- `smart wallet in` is not deterministic because the repo does not yet treat the operator's wallet list as the primary source of truth.

This produces false positives and misses the Base tokens the operator actually wants.

---

## 3. Design Principles

### 3.1 Deterministic Over Interpretive

Signal selection should happen in backend code, not in the LLM.

The agent may choose among strong backend-filtered candidates, but it must not:
- infer whether a wallet is smart
- infer whether a Base factory matters
- invent narrative alignment
- guess copycat metadata

### 3.2 Lane Separation

There are now three separate engines:
- `base opportunity engine`
- `cross-chain trending engine`
- `copycat mirror engine`

These lanes should not share broad scoring logic.

### 3.3 Explicit Operator Control

The operator's smart-wallet list is the source of truth.

No wallet is considered smart unless it appears in the maintained watchlist.

### 3.4 Reject Instead of Guess

If exact data is missing, the system should reject the candidate rather than hallucinate.

This is especially important for:
- copycat image
- symbol/name mirroring
- factory attribution
- source token metadata completeness

---

## 4. New Discovery Model

## 4.1 Base Lane

Base discovery is rebuilt around deterministic event-style signals.

A Base candidate exists only if it comes from one of these methods:
- `factory new pair`
- `pair volume burst`
- `smart wallet in`
- `bankr/clanker X tagged signal`

All Base factories are equal priority:
- `bankr`
- `clanker`
- `zora`
- `doppler`
- `virtual`

There is no per-factory bias in ranking.

### 4.1.1 Base Factory New Pair

The system should detect newly created Base pairs/tokens associated with the supported factory set.

The core output must include:
- factory name
- token address
- pair/pool identifier if available
- first-seen timestamp
- age in minutes

### 4.1.2 Base Volume Burst

A token becomes interesting when a very fresh pair shows burst behavior.

Burst logic should use backend thresholds, not agent judgement, based on:
- volume in recent window
- swap count in recent window
- acceleration relative to first observation
- freshness window

This lane is specifically for catching early momentum, not established mature pools.

### 4.1.3 Smart Wallet In

`Smart wallet in` is a deterministic rule based on a maintained watchlist.

The operator will supply wallets to monitor.

The system must:
- load a watchlist from a dedicated repo-managed file
- validate it with Zod
- treat it as read-only during agent loops
- detect when one or more watched wallets enter a qualifying Base token/pair

Optional later enrichment may include:
- wallet labels
- tags
- priority score

But phase 1 only needs deterministic inclusion from the watchlist.

### 4.1.4 X Fetch: Bankr and Clanker Only

X/Twitter fetch for Base is narrowed.

Only two tagged lanes matter:
- `bankr`
- `clanker`

These lanes should focus on:
- explicit deploy/create/launch intent
- explicit token references
- tagged messages relevant to Base deployment factories

Generic Base social discovery is no longer the primary path.

---

## 4.2 Cross-Chain Lane

For non-Base chains, the system should stop using broad candidate heuristics.

The new rule is simple:
- use only `top trending 1h`
- rank by volume and freshness
- maintain chain-specific source adapters
- do not reuse Base-specific burst or social logic here

Primary goal:
- produce a compact cross-chain shortlist with the highest 1h momentum

This applies to:
- `solana`
- `bsc`
- any future non-Base chain if added later

---

## 4.3 Copycat Lane

Copycat must become a strict mirror pipeline.

The system should only produce a copycat candidate if it can build an exact mirror payload.

Required exactness:
- source image reused exactly
- symbol mirrored exactly
- name mirrored exactly
- source token metadata anchored to the original token

If any exact mirror requirement fails, copycat must be rejected.

The backend should expose an `exactMirrorReady` or equivalent field so the agent cannot improvise.

---

## 5. Architecture Changes

## 5.1 Replace the Generic Base Board

The current Base board is too broad and should be replaced by a Base-specific opportunity engine.

New modules should separate:
- factory/pair detection
- burst detection
- smart-wallet inflow detection
- X tag detection
- final Base shortlist building

## 5.2 Split Base and Cross-Chain Ranking

Current mixed candidate ranking should be decomposed.

Target modules:
- `base-opportunity-engine`
- `crosschain-trending-engine`
- `copycat-mirror-engine`

Shared helpers are acceptable only if they are truly generic.

## 5.3 Narrow the Screener Prompt

The screener agent should no longer be asked to explore broad market possibilities.

It should receive:
- Base opportunities already filtered by backend rules
- cross-chain trending shortlist already filtered to 1h leaders
- copycat candidates only when exact mirror is possible

The prompt should explicitly forbid:
- inventing narrative
- inferring metadata
- guessing image URLs
- promoting unsupported candidates

---

## 6. Source of Truth for Smart Wallets

Smart wallets must live in a dedicated file in the repo.

Recommended path:
- `data/smart-wallets.json`

Requirements:
- Zod schema validation
- labels/tags optional
- deterministic load at runtime
- not writable by autonomous agent loops

Operator tooling may later support controlled updates, but the runtime decision logic must treat this file as authoritative.

---

## 7. Backend Output Contract

The agent should consume compact, explicit candidate payloads.

Base candidate payload should include fields like:
- `factory`
- `isNewPair`
- `pairAgeMinutes`
- `hasVolumeBurst`
- `smartWalletIn`
- `smartWalletMatches`
- `xSignalSource`
- `exactMirrorReady`
- `imageExact`

Cross-chain payload should include:
- `chain`
- `source`
- `volume1h`
- `swaps1h`
- `holderCount`
- `marketCap`
- `signalTimestamp`
- `rankContext`

Copycat payload should include:
- `exactMirrorReady`
- `sourceImageUrl`
- `sourceName`
- `sourceSymbol`
- `copycatMode: exact`

The agent must not reconstruct these facts itself.

---

## 8. Rollout Strategy

### Phase 1
- introduce smart-wallet watchlist
- add Base-specific deterministic signal modules
- narrow X fetch to bankr/clanker tags

### Phase 2
- split Base and cross-chain engines
- change screener intake to consume new lane-specific payloads

### Phase 3
- replace copycat heuristic path with exact mirror path
- remove old broad Base heuristics and stale prompts

---

## 9. Success Criteria

The redesign is successful when:
- Base candidates come only from the new deterministic methods
- cross-chain candidates come only from top trending 1h by volume
- copycat refuses incomplete mirrors instead of guessing
- agent prompts become smaller and more rigid
- tests prove that unsupported candidates never reach the agent

---

## 10. Non-Goals

This revamp does not try to:
- infer smart wallets automatically from on-chain behavior
- keep legacy broad Base discovery behavior alive
- let the agent invent missing token metadata
- bias one supported Base factory over another

