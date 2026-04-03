# Base Revamp Implementation Plan

> Canonical implementation plan for the 2026-03-30 Base/cross-chain/copycat redesign.

**Goal:** Replace the broad heuristic screener with deterministic Base discovery, strict 1h cross-chain trending, and exact-mirror copycat behavior.

**Architecture:** Split discovery into separate engines for Base, cross-chain trending, and copycat mirroring. Push candidate qualification into backend code so the screener agent only chooses among already-qualified candidates.

**Tech Stack:** TypeScript, Bun, Vitest, Zod, current Executor runtime.

---

## File Map

### Create
- `src/smart-wallets.ts`
- `src/smart-wallets.test.ts`
- `data/smart-wallets.json`
- `src/tools/base-pairs.ts`
- `src/tools/base-pairs.test.ts`
- `src/tools/base-burst.ts`
- `src/tools/base-burst.test.ts`
- `src/tools/base-wallet-flow.ts`
- `src/tools/base-wallet-flow.test.ts`
- `src/tools/base-opportunity-engine.ts`
- `src/tools/base-opportunity-engine.test.ts`
- `src/tools/crosschain-trending-engine.ts`
- `src/tools/crosschain-trending-engine.test.ts`
- `src/tools/copycat-mirror.ts`
- `src/tools/copycat-mirror.test.ts`

### Modify
- `src/tools/twitter.ts`
- `src/tools/candidate-board.ts`
- `src/tools/base-ecosystem.ts`
- `src/tools/handlers/intel.ts`
- `src/agents/screener.ts`
- `src/tools/definitions.ts`
- `src/types.ts`
- `README.md`
- `.env.example`

### Remove or Decommission Later
- old broad Base ranking helpers after parity is proven
- stale screener prompt text that still references generic Base flow heuristics

---

## Task 1: Smart Wallet Source of Truth

**Files:**
- create `src/smart-wallets.ts`
- create `src/smart-wallets.test.ts`
- create `data/smart-wallets.json`

- [ ] Add Zod schema for smart-wallet watchlist entries.
- [ ] Support deterministic read/load behavior.
- [ ] Reject malformed entries.
- [ ] Ensure autonomous agents cannot mutate this file through their normal tool surface.
- [ ] Add tests for parse success, parse failure, empty list, and label/tag preservation.

Output:
- a validated watchlist service the rest of the revamp can trust

---

## Task 2: Base Factory Pair Detection

**Files:**
- create `src/tools/base-pairs.ts`
- create `src/tools/base-pairs.test.ts`

- [ ] Define supported Base factories as an equal-priority set:
  - `bankr`
  - `clanker`
  - `zora`
  - `doppler`
  - `virtual`
- [ ] Build pair/new-token ingestion around those factories only.
- [ ] Emit normalized records with:
  - token address
  - factory
  - pair identifier if available
  - first seen timestamp
  - age/freshness
- [ ] Add tests for factory normalization and unsupported-factory rejection.

Output:
- deterministic `new pair` signal source for Base

---

## Task 3: Base Volume Burst Engine

**Files:**
- create `src/tools/base-burst.ts`
- create `src/tools/base-burst.test.ts`

- [ ] Define burst thresholds and freshness windows in backend code.
- [ ] Detect early volume/swap acceleration on very fresh Base pairs.
- [ ] Emit backend booleans such as:
  - `isNewPair`
  - `hasVolumeBurst`
  - `pairAgeMinutes`
- [ ] Add tests for:
  - strong burst
  - weak burst
  - stale pair rejected

Output:
- deterministic Base burst scoring independent of the LLM

---

## Task 4: Smart Wallet Inflow Detection

**Files:**
- create `src/tools/base-wallet-flow.ts`
- create `src/tools/base-wallet-flow.test.ts`

- [ ] Detect watched-wallet entries into Base tokens/pairs.
- [ ] Only classify `smartWalletIn=true` if the wallet is present in the watchlist.
- [ ] Preserve exact matched wallet addresses and labels in output.
- [ ] Add tests proving non-watchlist wallets never produce the flag.

Output:
- deterministic `smart wallet in` lane

---

## Task 5: X Fetch Narrowing

**Files:**
- modify `src/tools/twitter.ts`
- add or update tests there

- [ ] Remove broad generic Base social fetch as a primary signal source.
- [ ] Keep only two deterministic tag lanes:
  - `bankr`
  - `clanker`
- [ ] Require explicit deploy/create/launch intent or equivalent tagged signal.
- [ ] Make output machine-friendly:
  - source lane
  - tagged account
  - parsed token refs
  - created timestamp
- [ ] Add tests for:
  - valid bankr-tagged deploy signal
  - valid clanker-tagged deploy signal
  - generic Base chatter rejection

Output:
- narrow operator-grade X lane for Base

---

## Task 6: Base Opportunity Engine

**Files:**
- create `src/tools/base-opportunity-engine.ts`
- create `src/tools/base-opportunity-engine.test.ts`
- modify `src/tools/base-ecosystem.ts`

- [ ] Merge exactly four Base methods:
  - new pair
  - volume burst
  - smart wallet in
  - bankr/clanker tagged X signal
- [ ] Treat all supported factories as equal.
- [ ] Produce compact deterministic Base candidates.
- [ ] Include fields like:
  - `factory`
  - `isNewPair`
  - `hasVolumeBurst`
  - `smartWalletIn`
  - `smartWalletMatches`
  - `xSignalSource`
- [ ] Add tests showing unsupported Base candidates never appear.

Output:
- replacement for the old broad Base board

---

## Task 7: Cross-Chain Trending Engine

**Files:**
- create `src/tools/crosschain-trending-engine.ts`
- create `src/tools/crosschain-trending-engine.test.ts`
- modify `src/tools/candidate-board.ts`

- [ ] Replace broad cross-chain heuristics with `top trending 1h by volume`.
- [ ] Keep sources strict and backend-ranked.
- [ ] Ensure Base logic is not reused here.
- [ ] Add tests proving:
  - 1h top-volume candidates are preferred
  - stale/weak candidates are excluded
  - Base-only signals cannot leak into this engine

Output:
- simple, strict non-Base shortlist

---

## Task 8: Copycat Mirror Engine

**Files:**
- create `src/tools/copycat-mirror.ts`
- create `src/tools/copycat-mirror.test.ts`

- [ ] Replace heuristic copycat qualification with exact mirror qualification.
- [ ] Require:
  - exact source name
  - exact source symbol
  - exact source image
- [ ] Emit a hard backend flag such as `exactMirrorReady`.
- [ ] Reject candidates missing exact metadata.
- [ ] Add tests proving missing image or metadata prevents copycat candidacy.

Output:
- no-hallucination copycat path

---

## Task 9: Screener Intake and Prompt Revamp

**Files:**
- modify `src/tools/handlers/intel.ts`
- modify `src/agents/screener.ts`
- modify `src/tools/definitions.ts`

- [ ] Change screener intake so Base and cross-chain lanes are separate in backend behavior.
- [ ] Remove wording that encourages broad exploration.
- [ ] Make prompt rely on backend-qualified candidates only.
- [ ] Explicitly forbid inferred metadata and guessed copycat images.
- [ ] Add runtime tests for:
  - Base deterministic candidate intake
  - cross-chain strict intake
  - exact copycat-only intake

Output:
- smaller hallucination surface for the screener agent

---

## Task 10: Decommission Legacy Heuristics

**Files:**
- modify `src/tools/candidate-board.ts`
- modify or remove old helpers in `src/tools/base-ecosystem.ts`

- [ ] Remove stale broad heuristics after new engines cover the needed paths.
- [ ] Keep only helpers that still serve the new architecture.
- [ ] Update docs and comments so they match the new method.

Output:
- no mixed old/new screening model inside the repo

---

## Verification

- [ ] `bun run test`
- [ ] `bun run typecheck`
- [ ] targeted tests for each new engine
- [ ] runtime tests proving unsupported candidates never reach the agent

Success condition:
- Base lane only uses the new deterministic methods
- non-Base lane only uses top trending 1h by volume
- copycat requires exact mirror readiness
- agent prompt no longer has room to invent unsupported candidates

