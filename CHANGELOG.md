# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2026-05-12

### Added

- Initial `ssh-blast` CLI.
- `ssh-blast run <command>` for parallel remote command execution.
- `ssh-blast check` for SSH handshake checks.
- `ssh-blast hosts` for host file inspection.
- Configurable concurrency limits.
- Per-host and global timeouts.
- Real-time stdout/stderr streaming with host labels.
- Aggregated summary table with host, status, exit code, duration, and snippet.
- JSON output via `--json`.
- Dry-run support via `--dry-run`.
- Hosts file parser supporting simple, `user@host:port`, CSV, and IPv6 formats.
- Environment-based auth and defaults.
- Append-only NDJSON audit log.
