# ssh-blast

```text
          __         __     __          __ 
   _____ / /_  _____/ /_   / /_  ____ _/ /_
  / ___// __ \/ ___/ __ \ / __ \/ __ \/ __/
 (__  )/ / / (__  ) / / // /_/ / /_/ / /_  
/____//_/ /_/____/_/ /_//_.___/\__,_/\__/  

Parallel SSH command executor
```

[![npm version](https://img.shields.io/npm/v/ssh-blast.svg)](https://www.npmjs.com/package/ssh-blast)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)

`ssh-blast` runs the same SSH command across many hosts concurrently, streams output in real time, aggregates results, and returns a non-zero exit code when any host fails.

## ✨ Features

- **Parallel execution** — run commands on many hosts with a configurable concurrency limit.
- **Real-time streaming** — see each host's stdout/stderr as it arrives.
- **Aggregated results** — summary table with host, exit code, duration, and output snippet.
- **Timeout control** — per-host timeout and optional global timeout.
- **Exit code tracking** — failed hosts are detected and flagged.
- **JSON output** — `--json` emits machine-readable output for automation.
- **Config file** — `hosts.txt` supports one host per line or CSV-style entries.
- **Environment auth** — use ssh-agent, private keys, password, and env-based defaults.
- **Color-coded terminal output** — success is green, failure is red, timeout is yellow.
- **Dry-run mode** — inspect hosts and commands without opening SSH connections.
- **Audit logging** — append-only NDJSON log at `log/ssh-blast.log` by default.

## 🏃 Quick start

```bash
# Install globally after publish
npm install -g ssh-blast

# Or run from this repository
npm install
npm link

# Create a hosts file
cat > hosts.txt <<'HOSTS'
ubuntu@server-a.example.com:22
server-b.example.com,deploy,2222,~/.ssh/id_ed25519
HOSTS

# List parsed hosts
ssh-blast hosts --hosts ./hosts.txt

# Check SSH handshakes
ssh-blast check --hosts ./hosts.txt --concurrency 5 --timeout 10000

# Run a command everywhere
ssh-blast run "uptime" --hosts ./hosts.txt

# Machine-readable output
ssh-blast run "df -h /" --hosts ./hosts.txt --json

# Show what would run
ssh-blast run "uname -a" --hosts ./hosts.txt --dry-run
```

## ⚙️ Configuration

### Hosts file format

By default, `ssh-blast` reads `./hosts.txt`. Override it with `--hosts` or `SSH_BLAST_HOSTS`.

```text
# Simple host; user defaults to SSH_BLAST_USER or local username, port defaults to 22
server-a.example.com

# user@host:port
ubuntu@server-b.example.com:2222

# CSV: host,user,port,privateKeyPath
server-c.example.com,deploy,22,~/.ssh/id_ed25519

# IPv6
admin@[2001:db8::10]:22
```

### Environment variables

Create a `.env` file or export variables in your shell:

```bash
SSH_BLAST_HOSTS=./hosts.txt
SSH_BLAST_USER=deploy
SSH_BLAST_PORT=22
SSH_BLAST_KEY=~/.ssh/id_ed25519
SSH_BLAST_PASSWORD=optional-password
SSH_BLAST_CONCURRENCY=10
SSH_BLAST_TIMEOUT=30000
SSH_BLAST_GLOBAL_TIMEOUT=0
SSH_BLAST_LOG=./log/ssh-blast.log
```

Authentication priority:

1. Per-host CSV private key path.
2. `SSH_BLAST_KEY` / `SSH_PRIVATE_KEY`.
3. `SSH_BLAST_PASSWORD`.
4. `SSH_AUTH_SOCK` ssh-agent/default SSH auth.

## 📋 Command reference

| Command | Description | Common options |
|---|---|---|
| `ssh-blast run <command>` | Run a shell command on every configured host. | `--hosts`, `--concurrency`, `--timeout`, `--global-timeout`, `--json`, `--dry-run`, `--log` |
| `ssh-blast check` | Perform SSH handshake checks without running a remote command. | `--hosts`, `--concurrency`, `--timeout`, `--global-timeout`, `--json`, `--dry-run`, `--log` |
| `ssh-blast hosts` | Parse and list configured hosts. | `--hosts`, `--json` |

### Global options

| Option | Default | Description |
|---|---:|---|
| `-H, --hosts <file>` | `./hosts.txt` | Hosts file path. |
| `-c, --concurrency <n>` | `10` | Maximum concurrent SSH connections. |
| `-t, --timeout <ms>` | `30000` | Per-host timeout in milliseconds. |
| `-g, --global-timeout <ms>` | `0` | Overall timeout. `0` disables it. |
| `--json` | `false` | Print JSON only. Useful in CI and scripts. |
| `--dry-run` | `false` | Show the planned action without connecting. |
| `--log <file>` | `./log/ssh-blast.log` | Append NDJSON audit log path. |
| `-V, --version` | — | Print CLI version. |
| `-h, --help` | — | Print help. |

## 📁 Project structure

```text
ssh-blast/
├── README.md
├── LICENSE
├── CHANGELOG.md
├── package.json
├── .gitignore
├── bin/
│   └── ssh-blast.js       # CLI entry point
├── lib/
│   ├── config.js          # Config and hosts file loader
│   ├── executor.js        # SSH connection pool and execution engine
│   ├── formatter.js       # Table, JSON, and color output helpers
│   └── logger.js          # Append-only NDJSON audit logger
├── config/
│   └── hosts.example.txt
├── log/
│   └── .gitkeep
└── rules/
    └── .gitkeep
```

## 🧪 Development

```bash
npm install
node ./bin/ssh-blast.js hosts --hosts ./config/hosts.example.txt
node ./bin/ssh-blast.js check --hosts ./config/hosts.example.txt --dry-run
```

The implementation is plain ESM JavaScript with `async`/`await` throughout. Core code is intentionally commented so it is easy to audit and extend.

## 📝 CHANGELOG

See [CHANGELOG.md](./CHANGELOG.md).

### v1.0.0

- Initial release.
- Parallel SSH execution using `ssh2`.
- Real-time stdout/stderr streaming.
- Aggregated result summaries.
- Connection checks.
- JSON output.
- Dry-run mode.
- Hosts file parsing.
- Per-host and global timeout support.
- NDJSON audit logging.

## 📄 License

MIT © ssh-blast contributors. See [LICENSE](./LICENSE).
