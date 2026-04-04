# Clank n Claw - Executor — AGENTS.md

This file provides context for AI coding agents (Codex, Cursor, etc.) working on this codebase.

## Project Summary
Autonomous Base chain token deployer. Detects cross-chain trending tokens, deploys on Base via Clanker SDK v4, profits from LP fees.

## Technology Stack
- TypeScript (strict), bun, viem, clanker-sdk/v4, openai (OpenRouter), node-cron, telegraf, zod, pino, vitest, biome

## Module Boundaries
Each file has one responsibility. Do not add code to a file that belongs in another file.

## Critical Rules
- ALL `rewards.recipients[i].admin` must equal `OUR_WALLET` in every deploy (v4 API)
- `OUR_WALLET` must appear as a `recipient` in the rewards array
- Do not add `any` types — use generics or `unknown` with type guards
- All external API responses must be validated with Zod before use
- Tests use vitest with `vi.hoisted()` + class-based mocks for constructors (Telegraf, OpenAI)
- Import from `'vitest'` NOT `'bun:test'`
- `.env` is for secrets/endpoints only; deterministic policy belongs in `config/*.json`
- `user-config.json` is for runtime overrides only and must not become a policy dump

## How the ReAct Loop Works
`src/agent.ts` runs a loop: LLM call → if tool_calls in response → executeTool → push result back to messages → repeat until no tool calls. Current max steps are role-specific: `SCREENER` 14, `MANAGER` 12, `GENERAL` 14.

## How to Run
```bash
bun run src/index.ts    # start agents + CLI entry
executor start          # CLI: start cron agents
bun run test            # tests (vitest)
```

## Files an Agent Should Know About
- `src/types.ts` — all shared types (read first)
- `src/tools/executor.ts` — all tool dispatch + safety checks
- `src/tools/deployer.ts` — deploy logic and reward config
- `src/tools/definitions.ts` — tool schemas
- `src/agent.ts` — ReAct loop

## Lean Discovery Architecture Updates
- **X/Twitter Removal**: The `twitter.ts` module was deleted. Social signals are now sourced via `nitter.ts` (scraping) and `farcaster.ts` (Warpcast API).
- **Images/Metadata Backup**: DexScreener fallbacks are no longer heavily relied upon. Pinata is the primary asset upload route (ref: `pinata-cache.ts`).
- **Control Plane**: A new `dashboard/` server + websockets and an interactive terminal GUI (`tui/`) is now available for monitoring and ops. Do not assume log files are the only operational interface.
