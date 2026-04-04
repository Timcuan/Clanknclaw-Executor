# Executor — VPS Operations

## Setup

1. Create user: `sudo useradd -m -s /bin/bash executor`
2. Install Bun: `curl -fsSL https://bun.sh/install | bash` (as executor user)
3. Clone repo: `git clone <repo> /home/executor/Executor`
4. Copy .env: `cp .env.example .env && nano .env`
5. Install deps: `bun install`

## Systemd

```bash
sudo cp ops/systemd/executor.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable executor
sudo systemctl start executor
sudo journalctl -u executor -f
```

## Logrotate

```bash
sudo cp ops/logrotate/executor /etc/logrotate.d/executor
sudo logrotate -d /etc/logrotate.d/executor  # dry run
```

## Health check

```bash
bun run cli health --json
```

## Update

```bash
git pull && bun install && sudo systemctl restart executor
```
