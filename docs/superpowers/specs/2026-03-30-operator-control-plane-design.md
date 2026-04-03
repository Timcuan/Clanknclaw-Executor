# Executor Operator Control Plane
> Canonical design for the modern TUI, operator agent module, memory system, and control-surface revamp.

**Design Spec** · 2026-03-30

---

## 1. Goal

Build a modern operator control plane for Executor that replaces noisy Telegram-first operations with a maintainable, powerful terminal-native system.

The target behavior is:
- `TUI` becomes the primary operator surface
- `Telegram` becomes a thin remote companion
- `one visible operator agent` handles user interaction
- backend logic remains deterministic and modular
- memory and learning become explicit subsystems, not prompt accidents

---

## 2. Core Decision

The best design is a `3-layer control model`.

### 2.1 Deterministic Core

The core owns all real system behavior:
- discovery engines
- deploy execution
- copycat mirror validation
- policies
- state
- approvals

The core never depends on the chat agent.

### 2.2 Operator Brain

There is one visible AI operator agent.

Its job is to:
- explain system state
- answer operator questions
- summarize candidates
- trigger actions through the action layer

It does **not** own discovery logic or deploy validation.

### 2.3 Operator Surfaces

The two operator surfaces are:
- `modern TUI`
- `Telegram`

Neither surface should implement business logic directly.

Both must call the same backend action layer.

---

## 3. Why One Visible Agent Is Better

A multi-persona visible agent model is worse here.

Why:
- state fragments across personas
- memory becomes ambiguous
- operator mental model becomes harder
- debugging agent behavior becomes harder

The better pattern is:
- `one visible Operator Agent`
- several internal non-chat services

Internal services may include:
- `memory curator`
- `policy checker`
- `decision explainer`
- `postmortem summarizer`

These are services, not chat personas.

---

## 4. TUI Design

## 4.1 TUI Technology Choice

The recommended TUI stack is:
- `Ink`
- `@inkjs/ui`

Reason:
- same TypeScript ecosystem as the repo
- modern terminal layout model
- flexible enough for a multi-pane control app
- avoids introducing a second runtime like Python/Textual

The TUI should live inside the repo and share the same domain modules as the rest of Executor.

## 4.2 TUI Layout

The TUI should use a three-pane layout plus footer controls.

### Left Pane

Focused state:
- Base opportunity queue
- cross-chain trending queue
- copycat exact-ready queue
- smart-wallet inflow queue
- health overview

### Center Pane

Live process/event stream:
- new pair detected
- volume burst detected
- smart wallet in
- X tagged signal seen
- relay/source degradation
- deploy started/completed/failed
- rejected candidate reasons

### Right Pane

Operator AI chat pane:
- streaming replies
- multiline input
- command history
- action confirmations
- tool/result trace

### Footer / Command Bar

Compact controls:
- current mode
- active selection
- approval state
- hotkeys
- urgent alert counter

---

## 5. TUI Interaction Model

The TUI is not read-only.

It supports:
- pause/resume agent loops
- blacklist candidates or tokens
- inspect candidate details
- inspect exact mirror readiness
- approve or reject deploy
- retry failed actions
- invoke operator AI actions
- inspect recent lessons and outcomes

This makes TUI the primary control plane.

---

## 6. Telegram Redesign

Telegram becomes the remote companion, not the main console.

Its role is limited to:
- critical alerts
- approval prompts
- quick commands
- status snapshots
- direct chat with the Operator Agent when away from TUI

Telegram should stop carrying:
- verbose routine skip messages
- detailed observability streams
- long freeform reasoning dumps

That noise belongs in TUI or logs.

---

## 7. Operator Agent Module

The operator agent should become a first-class module.

Recommended structure:
- `src/operator-agent/chat/`
- `src/operator-agent/context/`
- `src/operator-agent/memory/`
- `src/operator-agent/policies/`
- `src/operator-agent/actions/`

### 7.1 Responsibilities

The Operator Agent should:
- understand the system deeply
- answer questions about runtime, candidates, health, and recent actions
- trigger actions through typed commands
- explain why something was deployed, skipped, blocked, or rejected

### 7.2 Non-Responsibilities

The Operator Agent must not:
- invent candidate metadata
- invent exact mirror payloads
- infer smart-wallet status
- override policy by itself
- mutate core state outside the action layer

---

## 8. Memory and Learning Design

The agent should have powerful memory, but it must be curated.

## 8.1 Memory Stores

Use four distinct stores.

### Working Memory

Short-lived session context:
- current chat
- selected candidate
- current pane state
- in-progress approvals

### Operational Memory

Operator-facing events:
- approvals
- overrides
- blacklist actions
- emergency pauses
- manual interventions

### Outcome Memory

Real historical outcomes:
- deployed token outcomes
- copycat outcomes
- fee outcomes
- missed opportunities
- failed deploy causes

### Curated Lessons

Only promoted, durable insights.

These should be derived from outcome memory, never written directly by freeform chat.

## 8.2 Promotion Rule

Raw observations do not become durable memory automatically.

A lesson must be:
- grounded in a real event
- specific
- reusable
- not contradictory to current policy

Only then it is promoted into curated lessons.

## 8.3 Learning Constraint

The agent may learn preferences and patterns, but it must not silently change deploy policy.

Learning informs:
- suggestions
- prioritization
- explanations

Learning must not directly mutate:
- watchlists
- deploy rules
- exact mirror constraints

---

## 9. Shared Action Layer

This is the most important backend change.

TUI and Telegram must not call internals directly.

They should call a shared action layer for:
- loop control
- candidate approval/rejection
- deploy execution
- blacklist management
- reward claims
- config updates
- lesson promotion

This keeps behavior consistent across control surfaces.

---

## 10. Folder Reorganization

The repo should be reorganized into clearer modules.

Recommended top-level structure:
- `src/app/`
- `src/discovery/`
- `src/deploy/`
- `src/operator-agent/`
- `src/interfaces/`
- `src/control/`
- `src/state/`
- `src/shared/`

### Discovery

- `src/discovery/base/`
- `src/discovery/crosschain/`
- `src/discovery/copycat/`

### Interfaces

- `src/interfaces/tui/`
- `src/interfaces/telegram/`

### Deploy

- `src/deploy/clanker/`

This makes lane boundaries explicit and lowers maintenance cost.

---

## 11. Clanker SDK Alignment

Clanker should be isolated behind a more explicit adapter boundary.

Recommended structure:
- `src/deploy/clanker/adapter.ts`
- `src/deploy/clanker/payload-builder.ts`
- `src/deploy/clanker/validators.ts`

Benefits:
- exact copycat validation becomes explicit
- Base deterministic deploy payloads become explicit
- image parity checks happen before deploy execution

The Clanker layer should receive only validated final payloads.

---

## 12. Rollout Strategy

This should be phased.

### Phase 1

- shared action layer
- folder boundary introduction
- TUI shell with panes
- read-only agent chat

### Phase 2

- interactive TUI controls
- Telegram simplification
- operator agent context builders

### Phase 3

- memory stores
- lesson promotion rules
- richer chat/action integration

### Phase 4

- full replacement of noisy Telegram-first operations
- polished approval workflow
- candidate drill-down and replay tools

---

## 13. Success Criteria

The revamp is successful when:
- TUI becomes the main place to operate Executor
- Telegram becomes quiet and useful
- one operator agent can explain and control the system without hallucinating
- memory improves operator usefulness without silently changing policy
- TUI and Telegram stay behaviorally consistent because both use the same action layer

