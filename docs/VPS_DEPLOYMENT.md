# 🖥️ VPS Remote Deployment (via `rsync` & `PM2`)

The generic execution runtime has natively shifted to managing deployments over robust `rsync` syncing linked against `.bun` binaries through the **PM2** process supervisor. 

This is the standard approach for remote Ubuntu VPS deployments where the destination folder (e.g., `~/executor`) isn't directly bound to a raw `.git` commit tree, isolating environmental configurations like `user-config.json` and local state memory safely from repository resets.

---

### Step 1: Push Local Updates to Remote via Rsync

By passing `.git` dependencies or `data/` local logs, you can synchronize changes from an active repository.

```bash
rsync -avz -e "ssh -p 2222 -o StrictHostKeyChecking=no" \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude 'data' \
  --exclude 'logs' \
  --exclude '.env' \
  --exclude 'user-config.json' \
  . timcmadeit@65.108.144.95:~/executor
```
*Note: Ensure to update the IP, SSH Port, and SSH authorized keys to respect your particular networking rules.*

### Step 2: Install Bun Dependencies Remotely
Once synced, access the Virtual Private Server to apply new package constraints.

```bash
ssh -p 2222 timcmadeit@65.108.144.95
```

Navigate into your project directory and trigger `bun install` pointing to your `.bun` global binary.

```bash
cd ~/executor
~/.bun/bin/bun install
```

### Step 3: PM2 Supervisor Startup & Management
`executor` is designed to be monitored continuously outside of local terminal attachments.

```bash
# Registering the new executor index to PM2
pm2 start 'bun run src/index.ts' --name "executor"

# Or if an update was just synchronized:
pm2 restart executor
```

You can observe active health metrics or streaming runtime outputs using:
```bash
pm2 logs executor    # Streams active STDOUT/STDERR logs
pm2 list             # Table view of active memory & CPU allocation
```

### Configuration Protections
The explicit use of the Rsync exclusions ensures that when `pm2 restart` hooks the updated `src`, the application will seamlessly restart relying upon the following un-touched configurations on the VPS:
- local state files (`data/state.json`, `data/lessons.json`)
- blacklist tokens (`data/token-blacklist.json`)
- runtime overrides (`user-config.json`)
- persistent local `bun.lock` (until overridden specifically or managed remotely).

### GMGN on VPS
`GMGN` is often the first source to be blocked on commodity VPS IP ranges.

Current runtime behavior:
- direct GMGN requests use browser-like headers
- if direct access is blocked or fails at the network layer, Executor may attempt a best-effort free proxy check
- free proxy success is not guaranteed on VPS IP ranges; some VPSes receive HTML challenge pages instead of JSON
- the real operational fallback path is Dexscreener and GeckoTerminal, which should continue to work even when GMGN is unavailable

Recommended VPS env:
```bash
GMGN_BASE_URL=https://gmgn.ai
# Optional if you have a stable upstream proxy you control or pay for:
# GMGN_PROXY_URL=...
```

If you previously used `GMGN_API_ENDPOINT`, it is still supported. `GMGN_BASE_URL` is the operator-facing default.

For live diagnosis from the VPS itself:
```bash
cd ~/executor
~/.bun/bin/bun run scripts/vps-diag.ts
```
This will print:
- direct GMGN status/sample
- free proxy status/sample plus whether valid JSON was returned
- Dexscreener and GeckoTerminal status/sample

### Relay Direction
The file-based GMGN collector relay has been removed.

Current direction:
- VPS uses source-native fallbacks locally today
- Cloudflare Worker relay is the planned external relay plane
- architecture and implementation steps live in the Cloudflare relay design and plan docs under `docs/superpowers/`
