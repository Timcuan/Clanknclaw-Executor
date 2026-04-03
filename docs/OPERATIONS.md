# Operations

## Production Defaults

- `SCREENER`: enabled, interval `5 minutes`
- `MANAGER`: paused by default

This keeps the runtime cheap and predictable:

- discovery stays continuous
- fee claims stay manual unless the operator explicitly enables manager automation

## Wallet Roles

Executor uses separate wallet concepts:

- `signer wallet`
  - derived from `PRIVATE_KEY`
  - or `walletOverrides.signerPrivateKey`
  - signs deploy and claim transactions
  - shown in `/status`
- `OUR_WALLET`
  - canonical env wallet
  - used as reward admin in Clanker reward recipients
- `tokenAdmin` and `feeRecipient`
  - operator-configurable
  - default to `OUR_WALLET`

## Telegram Control

Manual manager operations:

- `/claim`
- `/runagent manager`
- `/resumeagent manager`
- `/pauseagent manager`

Runtime inspection:

- `/status`
- `/health`
- `/agents`
- `/sources`
- `/baseflow`
- `/deployprefs`
- `/quietnotif action|warning|info|silent`

Notification level meanings:

- `action`: deploy, claim, dead token
- `warning`: action + source/runtime warnings
- `info`: warning + routine informational summaries
- `silent`: no autonomous notifications

Default production level is `warning`.

## Healthcheck

Use the CLI health probe before and after restarts:

```bash
executor health
```

It verifies:

- required env is present
- Telegram bot token + authorized chat are configured
- persisted screener/manager runtime state can be read
- persisted source-health snapshot is available

The Telegram `/health` command reads the same persisted runtime snapshot that production updates while running.

## Process Supervision

Production should run under `systemd`, not `nohup`.

Repo artifacts:

- `ops/systemd/executor.service`
- `ops/logrotate/executor`

Recommended commands:

```bash
sudo cp ops/systemd/executor.service /etc/systemd/system/executor.service
sudo cp ops/logrotate/executor /etc/logrotate.d/executor
sudo systemctl daemon-reload
sudo systemctl enable executor
sudo systemctl restart executor
sudo systemctl status executor
```

`ExecStartPre` runs `executor health` logic before the daemon starts.

## Source Alerts

Source degradation and recovery now send throttled Telegram alerts.

Current intent:

- alert once when a source enters `degraded` or `cooldown`
- alert once again when the source recovers to `healthy`
- avoid repeating the same source/status/error every cycle

## Screening Behavior

Screener does not stop on low ETH balance.

It only skips when:

- there are no actionable Base-native signals
- and there are no explicit social deploy triggers

If a deploy cannot afford gas, the transaction fails naturally at execution time.

## Source Priority

Production prioritizes:

1. Base-native X deploy signals
2. Bankr-style deploy lanes
3. Zora Base discovery
4. Base Dex activity
5. Dexscreener / GeckoTerminal fallback

`GMGN` is optional enrichment, not a hard dependency.
