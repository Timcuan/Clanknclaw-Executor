# Config Architecture Implementation Plan

> Canonical implementation plan for the Executor configuration redesign.

**Goal:** Replace the mixed config model with a clean split between secrets, policy, and runtime overrides.

**Architecture:** Introduce domain-specific config files and loaders, keep `.env` for secrets only, and preserve `user-config.json` for safe runtime overrides.

**Tech Stack:** TypeScript, Bun, Zod, existing Executor runtime.

---

## File Map

### Create
- `config/system.json`
- `config/base-factories.json`
- `config/base-thresholds.json`
- `config/crosschain-thresholds.json`
- `config/copycat-policy.json`
- `config/telegram-policy.json`
- `config/relay-policy.json`
- `config/smart-wallets.json`
- `src/config/domains/system.ts`
- `src/config/domains/base-factories.ts`
- `src/config/domains/base-thresholds.ts`
- `src/config/domains/crosschain-thresholds.ts`
- `src/config/domains/copycat-policy.ts`
- `src/config/domains/telegram-policy.ts`
- `src/config/domains/relay-policy.ts`
- `src/config/domains/smart-wallets.ts`
- `src/config/runtime-overrides.ts`
- `src/config/secrets.ts`
- `src/config/domains/*.test.ts`

### Modify
- `src/config.ts`
- `src/config.test.ts`
- `src/wallet.ts`
- `src/cli/commands/config.ts`
- `.env.example`
- `README.md`
- `AGENTS.md`

---

## Migration Notes

Current repo behavior that must be preserved during migration:
- existing callers of [src/config.ts](/Users/aaa/Projects/Executor/src/config.ts) should continue to work while downstream modules are migrated
- signer-related local behavior in [src/wallet.ts](/Users/aaa/Projects/Executor/src/wallet.ts) must remain safe and explicit
- CLI config mutation in [src/cli/commands/config.ts](/Users/aaa/Projects/Executor/src/cli/commands/config.ts) must become narrower, not disappear
- env validation must stay strict for secrets while no longer becoming a dumping ground for policy knobs

---

## Task 1: Define Domain Schemas

**Files:**
- create `src/config/domains/*.ts`
- create matching tests

- [ ] Add Zod schemas for each policy domain.
- [ ] Normalize loaded values into runtime-safe shapes.
- [ ] Add failure-path tests for malformed config.

---

## Task 2: Add Repo-Managed Policy Files

**Files:**
- create `config/*.json`

- [ ] Add starter policy files with sane defaults.
- [ ] Keep values deterministic and non-secret.
- [ ] Add comments to docs describing each file’s purpose.

---

## Task 3: Add Secrets Loader Boundary

**Files:**
- create `src/config/secrets.ts`
- modify `.env.example`

- [ ] Move secret parsing and validation behind a dedicated module.
- [ ] Keep `.env` limited to credentials/endpoints.
- [ ] Remove policy-like values from `.env.example`.

---

## Task 4: Add Runtime Override Boundary

**Files:**
- create `src/config/runtime-overrides.ts`
- modify `src/config.ts`
- modify `src/cli/commands/config.ts`

- [ ] Define which fields are overrideable.
- [ ] Define which fields are locked and cannot be overridden locally.
- [ ] Reject CLI writes to locked policy fields with a clear error.
- [ ] Add tests for merge precedence and locked-field behavior.

---

## Task 5: Build Compatibility Facade

**Files:**
- modify `src/config.ts`
- modify `src/config.test.ts`
- modify `src/wallet.ts`

- [ ] Keep `src/config.ts` as the compatibility entrypoint during migration.
- [ ] Internally compose:
  - defaults
  - policy files
  - runtime overrides
  - secrets
- [ ] Preserve existing callers until domain migration is complete.

---

## Task 6: Move Smart Wallet and New Policies First

**Files:**
- `config/smart-wallets.json`
- `config/base-factories.json`
- `config/base-thresholds.json`
- `config/copycat-policy.json`

- [ ] Migrate the most important revamp policy first.
- [ ] Ensure Base engine and copycat engine read these domains directly.

---

## Task 7: Documentation and Provenance

**Files:**
- modify `README.md`
- modify `AGENTS.md`

- [ ] Document the 3-layer model:
  - secrets
  - policy
  - runtime overrides
- [ ] Clarify which values belong where.
- [ ] Clarify that agent loops must not mutate locked policy domains.

---

## Task 8: Verification

- [ ] `bun run test`
- [ ] `bun run typecheck`
- [ ] malformed config tests
- [ ] merge precedence tests
- [ ] locked override tests
- [ ] config provenance tests
- [ ] CLI rejection tests for locked fields

Success condition:
- `.env` only holds secrets and endpoints
- policy lives in committed config files
- runtime overrides are clearly scoped
- config provenance is explainable to TUI and operator AI
