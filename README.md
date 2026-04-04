# Clank n Claw - Executor

<div align="center">
  <p><strong>Autonomous Base chain token deployer leveraging Lean Discovery Architecture and Clanker v4.</strong></p>
</div>

## 📌 Overview

The **Executor** is a highly resilient, autonomous agentic system designed to detect cross-chain trending tokens and instantly deploy counterparts on the Base network via the Clanker SDK v4. Utilizing an advanced LLM ReAct loop (Screener, Manager, General roles), the Executor ensures fast, precise token launches to capture LP fees without human intervention.

## ✨ Key Features

- **Autonomous Base Deployment**: Integrates smoothly with **Clanker SDK v4** to handle contract creation, LP provision, and reward routing automatically.
- **Lean Discovery Architecture**: 
  - Parses real-time social signals via **Farcaster (Warpcast)** and **Nitter**.
  - Analyzes smart-money trends, volume spikes, and smart wallet behaviors via **GMGN**.
- **AI Agent (ReAct) Loop**: Orchestrated through `src/agent.ts`, deploying specialized agents to evaluate (`SCREENER`), maintain (`MANAGER`), and govern (`GENERAL`) operations dynamically.
- **Advanced Control Plane**: Features a built-in WebSocket Dashboard and interactive **Terminal UI (TUI)** to monitor live decision trees, review candidate scorecards, and provide manual overrides on the fly.
- **Resilient Infrastructure**: Automated metadata and image caching via **Pinata IPFS** ensures permanent, censorship-resistant token assets.
- **Telegram Broadcasts**: Real-time logging and burst candidate alerts piped directly to a Telegram channel via the `Telegraf` runtime.

## 🛠️ Technology Stack

- **Runtime Engine**: [Bun](https://bun.sh/) for ultra-fast script execution and package management.
- **Language**: TypeScript (Strict Mode).
- **Web3 / Blockchain**: Viem, Clanker SDK v4.
- **AI Core**: OpenAI standard API (compatible with OpenRouter, Gemini, Claude).
- **Validation**: Zod for type-safe external API interfaces.
- **Testing & Quality**: Vitest, Biome, Pino (Structured Logging).

## 🚀 Quick Start

### 1. Prerequisites
- **Bun** (v1.0+) installed on your machine.
- Required credentials:
  - Private keys/RPC endpoints for Base network.
  - LLM API Key (OpenRouter/OpenAI-compatible).
  - Pinata JWT for IPFS uploads.
  - Telegram Bot Token (optional but recommended).

### 2. Installation
Clone the repository and install dependencies:
```bash
git clone <repository-url>
cd clank-n-claw-executor
bun install
```

### 3. Configuration
- **Secrets**: Create a `.env` file for all confidential variables (RPCs, API keys).
- **Policy Configs**: Tune behavior logic (urgency thresholds, notification rules) within the `config/*.json` policies. 
- **Runtime Overrides**: Dynamic parameter updates live in `user-config.json` and can be adjusted through the CLI/TUI.

### 4. Running the Application

**Start the main control loop:**
```bash
bun run src/index.ts
```

**Start the background cron schedulers:**
```bash
executor start
```

**Launch the Control Plane (TUI):**
Monitor agents, investigate candidates, and communicate via chat:
```bash
executor tui
```

**Run Test Suite:**
```bash
bun run test
```

## 🏗️ Architecture & Development Rules

To maintain an enterprise-grade standard, the following rules are strictly enforced:
- **Module Boundaries**: Single responsibility per file. No bloated modules.
- **Type Safety**: Strictly no `any` types. Rely on generics, `unknown`, and Zod parsing guarantees.
- **Testing Paradigm**: Use `vitest` exclusively. Favor class-based mocks and `vi.hoisted()` for external SDKs (Telegraf, Pinata, Viem).
- **v4 API Constraints**: Under Clanker SDK v4 rules, `OUR_WALLET` must accurately map to the intended `admin` of all active `rewards.recipients`.

## 📄 License
All rights reserved.