# Executor Config Architecture
> Canonical configuration design for the full revamp.

**Design Spec** · 2026-03-30

---

## 1. Goal

Define a configuration system that is safe, explicit, auditable, and maintainable for the new Executor architecture.

The configuration model must support:
- modern TUI and Telegram control surfaces
- deterministic discovery engines
- operator AI with memory
- Cloudflare relay
- exact copycat rules
- smart-wallet watchlists

It must also prevent a common failure mode:
- too much behavior hidden in `.env`

---

## 2. Core Decision

The best design is a **3-layer configuration model**.

### Layer 1: Secrets

Storage:
- `.env`

Purpose:
- secrets
- credentials
- private endpoints

Examples:
- RPC URLs
- API keys
- relay auth keys
- Telegram bot token
- signer private key

### Layer 2: Policy

Storage:
- versioned repo-managed config files

Purpose:
- deterministic system behavior
- business rules
- engine thresholds
- watchlists and allowlists

Examples:
- smart-wallet watchlist
- supported Base factories
- burst thresholds
- copycat exactness policy
- Telegram alert policy
- screener lane enablement

### Layer 3: Runtime Overrides

Storage:
- local persisted runtime config, e.g. `user-config.json`

Purpose:
- operational changes that should not require editing the repo
- temporary or machine-local adjustments

Examples:
- pause/resume state
- temporary alert quieting
- local UI preferences
- temporary approval mode
- emergency per-host overrides

---

## 3. Current Repository Audit

The current repo already has a usable config system, but it is too mixed for the planned revamp.

Current state:
- [src/config.ts](/Users/aaa/Projects/Executor/src/config.ts) mixes deterministic policy, defaults, and runtime-local behavior into one schema.
- `user-config.json` currently acts as both runtime override storage and the practical home for several policy-like knobs.
- [src/cli/commands/config.ts](/Users/aaa/Projects/Executor/src/cli/commands/config.ts) can currently mutate arbitrary dotted fields, which is too permissive for deterministic discovery and operator-control flows.
- [src/wallet.ts](/Users/aaa/Projects/Executor/src/wallet.ts) already depends on local overrides for signer behavior, so migration must preserve that safe path.
- relay, Telegram, the future TUI, and the future Operator Agent all need explainable config provenance rather than one opaque merged blob.

Conclusion:
- the current model was acceptable for the earlier architecture
- it is not strong enough for deterministic Base discovery, exact copycat, and a shared operator control plane
- formal separation is now required

---

## 4. Why `.env` Alone Is Not Enough

Putting everything in `.env` would make the new system fragile.

Problems:
- policy becomes hard to audit
- behavior drifts per machine
- watchlists become opaque
- review becomes difficult
- TUI/Telegram/operator AI can no longer reliably explain where a rule came from

Therefore:
- `.env` is for secrets only
- deterministic behavior must live in explicit config files

---

## 5. Recommended File Layout

Recommended top-level config layout:

- `config/system.json`
- `config/base-factories.json`
- `config/base-thresholds.json`
- `config/crosschain-thresholds.json`
- `config/copycat-policy.json`
- `config/telegram-policy.json`
- `config/relay-policy.json`
- `config/smart-wallets.json`
- `user-config.json`
- `.env`

Optional later:
- `config/tui-policy.json`
- `config/operator-agent.json`

This keeps policy visible and grouped by domain.

---

## 6. Ownership Rules

### `.env`

May contain:
- credentials
- keys
- endpoints
- secrets

Must not contain:
- watchlists
- deterministic lane thresholds
- factory allowlists
- copycat mirror rules
- alert routing policy

### `config/*.json`

May contain:
- deterministic behavior
- allowlists
- thresholds
- static policy
- feature flags that affect system semantics

Must be:
- committed
- Zod-validated
- explainable in TUI/Telegram/AI

### `user-config.json`

May contain:
- temporary overrides
- local machine preferences
- runtime operational knobs

Must not silently override:
- hard safety rules
- watchlist truth
- exact mirror constraints

---

## 7. Merge Order

The system should resolve config in this order:

1. built-in defaults
2. repo-managed policy files
3. local runtime override file
4. environment secrets

Important:
- secrets are not a replacement for policy
- runtime overrides may adjust allowed fields only
- safety-critical fields must stay locked

### 7.1 Provenance Requirement

The config system should preserve provenance for effective values.

At minimum, the runtime should be able to answer:
- effective value
- config domain
- source layer:
  - `default`
  - `policy`
  - `runtimeOverride`
  - `secret`
- backing file or env key

This is required because the future TUI and Operator Agent must explain:
- why a lane is enabled or disabled
- why a threshold has its current value
- whether a value is temporary or committed
- whether an operator action may change that value safely

---

## 8. Validation Model

Every config domain should have:
- a Zod schema
- a loader
- a normalized in-memory shape

Recommended modules:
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

This is better than one oversized config file.

---

## 9. Domains

## 9.1 System

Holds global non-secret behavior like:
- enabled lanes
- default deploy mode
- approval defaults
- global feature toggles

## 9.2 Base Factories

Holds the equal-priority supported factory set:
- `bankr`
- `clanker`
- `zora`
- `doppler`
- `virtual`

This should be policy, not environment.

## 9.3 Base Thresholds

Holds deterministic Base engine thresholds:
- new-pair freshness window
- burst thresholds
- wallet-in thresholds
- lane gating rules

## 9.4 Cross-Chain Thresholds

Holds strict 1h trending rules:
- min volume
- min swaps
- freshness rules
- lane size limits

## 9.5 Copycat Policy

Holds exactness rules:
- exact image required
- exact symbol required
- exact name required
- reject-on-missing policy

## 9.6 Telegram Policy

Holds alert/noise behavior:
- which event classes are allowed to notify
- quiet defaults
- approval routing policy

## 9.7 Relay Policy

Holds relay behavior:
- lane enablement
- per-lane fallback policy
- TTL constraints
- strictness mode

## 9.8 Smart Wallets

Holds the watchlist source of truth.

This should be explicit and versioned.

Minimum entry shape:
- address
- label
- tags
- enabled flag

---

## 10. TUI and Operator Agent Requirements

The new config system must be explainable.

That means the TUI and Operator Agent should be able to answer:
- which config source set this value?
- is this a policy value, secret, or runtime override?
- is this override temporary or committed?
- why is a candidate allowed or blocked?

This is only possible if config is domain-specific and typed.

---

## 11. Safety Locks

Certain config classes must never be agent-editable by default:
- signer secrets
- smart-wallet watchlist truth
- exact copycat policy
- reward safety rules
- supported Base factory policy

The operator may still update some of them through controlled workflows, but not through freeform autonomous mutation.

---

## 12. Override Boundaries

The system should explicitly distinguish between:
- values that may be changed at runtime
- values that may only be changed in committed policy files

Allowed runtime-override examples:
- alert quieting
- approval mode where policy permits it
- TUI presentation preferences
- emergency pause flags
- temporary relay enable/disable behavior

Locked policy examples:
- smart-wallet membership
- Base factory allowlist
- exact copycat requirements
- lane semantics
- hard deploy safety invariants

The rule is simple:
- runtime override may tune operations
- runtime override may not redefine what the system considers true

---

## 13. Rollout Strategy

### Phase 1

- introduce domain loaders and schemas
- keep current `config.ts` as a compatibility facade

### Phase 2

- move smart-wallets and new discovery thresholds into repo-managed policy files

### Phase 3

- split Telegram/TUI/runtime policy domains
- reduce legacy config sprawl

### Phase 4

- deprecate oversized mixed config paths and force domain-specific loading

---

## 12. Success Criteria

The config redesign is successful when:
- `.env` only contains secrets and endpoints
- deterministic behavior is visible in committed policy files
- runtime overrides are clearly separated
- TUI and operator AI can explain config provenance
- smart-wallet watchlist and copycat exactness rules are explicit and auditable
