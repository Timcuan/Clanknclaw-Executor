# Operator Control Plane Implementation Plan

> Canonical implementation plan for the modern TUI, operator agent module, memory subsystem, Telegram simplification, and folder reorganization.

**Goal:** Build a modern control plane for Executor with a primary TUI, a thinner Telegram surface, and a dedicated operator agent module with curated memory.

**Architecture:** Keep discovery and deploy logic deterministic, add a shared action layer, then build TUI and Telegram on top of that shared backend.

**Tech Stack:** TypeScript, Bun, Ink, @inkjs/ui, Vitest, Zod.

---

## File Map

### Create
- `src/control/actions.ts`
- `src/control/actions.test.ts`
- `src/operator-agent/chat/`
- `src/operator-agent/context/`
- `src/operator-agent/memory/`
- `src/operator-agent/policies/`
- `src/interfaces/tui/`
- `src/interfaces/tui/app.tsx`
- `src/interfaces/tui/app.test.tsx`
- `src/interfaces/tui/components/`
- `src/interfaces/tui/state/`

### Modify
- `src/telegram.ts`
- `src/telegram-format.ts`
- `src/cli/index.ts`
- `package.json`
- `README.md`
- `AGENTS.md`

### Reorganize
- move discovery code under `src/discovery/`
- move Clanker-specific deploy code under `src/deploy/clanker/`
- move shared helpers to `src/shared/`

---

## Task 1: Introduce Shared Action Layer

**Files:**
- create `src/control/actions.ts`
- create `src/control/actions.test.ts`

- [ ] Define typed actions for:
  - pause/resume loops
  - approve/reject deploy
  - blacklist token
  - retry deploy
  - claim rewards
  - inspect candidate
- [ ] Ensure TUI and Telegram can both use this layer.
- [ ] Add tests for action routing and policy enforcement.

---

## Task 2: Create Operator Agent Module

**Files:**
- create `src/operator-agent/chat/`
- create `src/operator-agent/context/`
- create `src/operator-agent/policies/`

- [ ] Build a single visible operator agent entrypoint.
- [ ] Add context builders for:
  - runtime state
  - discovery queues
  - deploy state
  - health snapshots
  - recent actions
- [ ] Add policy checks so agent-triggered actions still pass backend validation.

---

## Task 3: Add Memory System

**Files:**
- create `src/operator-agent/memory/`

- [ ] Implement four stores:
  - working memory
  - operational memory
  - outcome memory
  - curated lessons
- [ ] Add promotion rules from outcome memory to curated lessons.
- [ ] Ensure agent can read but not arbitrarily self-promote lessons.
- [ ] Add tests for promotion and retrieval behavior.

---

## Task 4: Build Modern TUI Shell

**Files:**
- create `src/interfaces/tui/app.tsx`
- create `src/interfaces/tui/app.test.tsx`
- create `src/interfaces/tui/components/`

- [ ] Build initial Ink-based app shell.
- [ ] Add left/center/right pane layout.
- [ ] Add footer/command bar.
- [ ] Render:
  - Base queue
  - cross-chain queue
  - copycat queue
  - health pane
  - event feed
  - AI chat pane

---

## Task 5: Add TUI State and Interaction

**Files:**
- create `src/interfaces/tui/state/`
- modify `src/interfaces/tui/components/`

- [ ] Add keyboard navigation.
- [ ] Add selection model.
- [ ] Add command palette or hotkey actions.
- [ ] Add approval/reject flow for actions.
- [ ] Add agent chat input with multiline support.

---

## Task 6: Simplify Telegram

**Files:**
- modify `src/telegram.ts`
- modify `src/telegram-format.ts`

- [ ] Remove noisy routine notifications.
- [ ] Keep:
  - critical alerts
  - approvals
  - compact status
  - quick commands
  - operator chat access
- [ ] Ensure Telegram uses the same action layer as TUI.

---

## Task 7: Reorganize Folders

**Files:**
- move existing modules into:
  - `src/discovery/`
  - `src/deploy/clanker/`
  - `src/interfaces/`
  - `src/control/`
  - `src/shared/`

- [ ] Move files incrementally.
- [ ] Maintain tests after each move.
- [ ] Keep imports clean and directional.

---

## Task 8: Integrate TUI With Operator Agent

**Files:**
- modify TUI app and operator-agent modules

- [ ] Wire chat pane to the operator agent.
- [ ] Expose contextual actions from selected panes.
- [ ] Stream action results back into the UI.
- [ ] Ensure the agent only acts through typed backend actions.

---

## Task 9: Align Clanker Deploy Control

**Files:**
- move/modify deploy modules under `src/deploy/clanker/`

- [ ] Ensure new control surfaces use explicit deploy actions.
- [ ] Add approval hooks where required.
- [ ] Preserve reward safety and exact mirror constraints.

---

## Task 10: Verification

- [ ] `bun run test`
- [ ] `bun run typecheck`
- [ ] TUI render tests
- [ ] operator agent context tests
- [ ] Telegram action-path tests
- [ ] folder-move regression checks

Success condition:
- TUI is the primary control plane
- Telegram is quieter and more useful
- operator agent is powerful but bounded
- memory is curated and maintainable
- folder structure is clearer and easier to extend

