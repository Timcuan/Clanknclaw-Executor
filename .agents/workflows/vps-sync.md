---
description: Synchronize local code with the remote VPS and restart the bot
---

# VPS Synchronization Workflow

Use this workflow to ensure that the production environment is always running the latest, most stable code.

### 1. Build and Test
Before deploying, always ensure the project builds correctly and all critical tests pass.
```bash
bun run build
bun run test
```

### 2. Automatic Deployment
Run the optimized deployment script to sync files and restart the systemd service.
// turbo
```bash
bun run deploy
```

### 3. Verify Status
Confirm that the bot is running and healthy on the VPS via systemd.
```bash
ssh -p 2222 timcmadeit@65.108.144.95 "sudo systemctl status executor"
```

### 4. Continuous Monitoring
Watch the logs for the next 60 seconds to ensure no immediate crashes or errors.
```bash
ssh -p 2222 timcmadeit@65.108.144.95 "journalctl -fu executor -n 20"
```
