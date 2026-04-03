---
description: Use Bun instead of Node.js, npm, pnpm, or vite.
globs: "*.ts, *.tsx, *.html, *.css, *.js, *.jsx, package.json"
alwaysApply: false
---

Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- Use `bun build <file.html|file.ts|file.css>` instead of `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

Use HTML imports with `Bun.serve()`. Don't use `vite`. HTML imports fully support React, CSS, Tailwind.

Server:

```ts#index.ts
import index from "./index.html"

Bun.serve({
  routes: {
    "/": index,
    "/api/users/:id": {
      GET: (req) => {
        return new Response(JSON.stringify({ id: req.params.id }));
      },
    },
  },
  // optional websocket support
  websocket: {
    open: (ws) => {
      ws.send("Hello, world!");
    },
    message: (ws, message) => {
      ws.send(message);
    },
    close: (ws) => {
      // handle close
    }
  },
  development: {
    hmr: true,
    console: true,
  }
})
```

HTML files can import .tsx, .jsx or .js files directly and Bun's bundler will transpile & bundle automatically. `<link>` tags can point to stylesheets and Bun's CSS bundler will bundle.

```html#index.html
<html>
  <body>
    <h1>Hello, world!</h1>
    <script type="module" src="./frontend.tsx"></script>
  </body>
</html>
```

With the following `frontend.tsx`:

```tsx#frontend.tsx
import React from "react";
import { createRoot } from "react-dom/client";

// import .css files directly and it works
import './index.css';

const root = createRoot(document.body);

export default function Frontend() {
  return <h1>Hello, world!</h1>;
}

root.render(<Frontend />);
```

Then, run index.ts

```sh
bun --hot ./index.ts
```

For more information, read the Bun API docs in `node_modules/bun-types/docs/**.mdx`.

## Project Note: Testing
This project uses **vitest** (not bun:test). Run tests with:
```bash
bun run test        # runs: vitest run
bun run test:watch  # runs: vitest
```
Test files import from `'vitest'`, NOT `'bun:test'`.

---

# Executor — Project Guide

## What This Project Does
Executor is an autonomous token deployer on Base chain. It detects tokens trending on Solana/BSC (via GMGN + Dexscreener + Twitter), deploys replicas on Base via Clanker SDK v4, and profits from 10% LP creator fees.

## Architecture Overview

```
Signal Sources (GMGN, Dexscreener, Twitter)
    ↓
SCREENER Agent (cron 15min) — ReAct loop → deploys via Clanker
    ↓
state.json (deployed token registry)
    ↑
MANAGER Agent (cron 5min) — monitors → claims fees → records lessons
    ↓
lessons.json → fed back to SCREENER via system prompt
```

## Critical Invariants (NEVER break these)
1. ALL `rewards.recipients[i].admin` MUST equal `OUR_WALLET` (Clanker v4 API uses recipients array)
2. `OUR_WALLET` MUST be a `recipient` in the rewards array (9990 bps)
3. Pinata upload MUST succeed before `deployToken()` is called
4. `state.json` is append-only — never delete entries, only update `status`
5. `data/lessons.json` is append-only

## Clanker SDK v4 API Notes
- Fee format: `{ type: 'static', clankerFee: 1000, pairedFee: 1000 }` — 100 = 1%, so 10% = 1000
- Rewards format: `{ recipients: [{ admin, recipient, bps, token }] }` — NOT the old creatorAdmin/interfaceAdmin fields
- `getTickFromMarketCap(mcap)` → `{ pairedToken, tickIfToken0IsClanker, tickSpacing }`
- `POOL_POSITIONS[PoolPositions.Standard]` for standard pool positions

## Adding a New Tool
1. Add function to appropriate `src/tools/*.ts` file
2. Add tool schema to `src/tools/definitions.ts` (SCREENER_TOOLS, MANAGER_TOOLS, or GENERAL_TOOLS)
3. Add dispatch `case` in `src/tools/executor.ts`
4. Update `src/prompt.ts` if the tool needs system prompt explanation
5. Write tests for the new tool

## Key Files
| File | Purpose |
|------|---------|
| `src/agent.ts` | ReAct loop — do not change without understanding the full tool call cycle |
| `src/tools/executor.ts` | ALL tool dispatch + safety checks |
| `src/tools/deployer.ts` | Clanker deploys + Pinata uploads — reward config is hardcoded here |
| `src/state.ts` | Deployed token registry — state.json is source of truth |
| `src/lessons.ts` | Lesson system — feeds into system prompts |
| `src/tools/definitions.ts` | Tool schemas in OpenAI function-call format |
