/**
 * Config and host loading helpers.
 *
 * Supported host file formats:
 *   user@example.com
 *   user@example.com:2222
 *   example.com
 *   example.com,ubuntu,2222
 *   user@example.com:2222,/path/to/key
 *
 * Authentication can come from host rows, environment variables, or ssh-agent.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { createReadStream } from 'node:fs';

export async function resolveRuntimeConfig(options) {
  const hostsPath = expandPath(options.hosts);
  const logPath = expandPath(options.log || './log/ssh-blast.log');
  const concurrency = normalizePositiveInteger(options.concurrency, 'concurrency', 10);
  const timeout = normalizePositiveInteger(options.timeout, 'timeout', 30000);
  const globalTimeout = normalizeNonNegativeInteger(options.globalTimeout, 'global-timeout', 0);

  return {
    hostsPath,
    logPath,
    concurrency,
    timeout,
    globalTimeout,
    publicConfig: { hostsPath, logPath, concurrency, timeout, globalTimeout }
  };
}

export async function loadHosts(hostsPath) {
  try {
    await fs.access(hostsPath);
  } catch {
    throw new Error(`Hosts file not found: ${hostsPath}`);
  }

  const hosts = [];
  const rl = readline.createInterface({ input: createReadStream(hostsPath), crlfDelay: Infinity });
  let lineNumber = 0;

  for await (const rawLine of rl) {
    lineNumber += 1;
    const line = stripComment(rawLine).trim();
    if (!line) continue;
    hosts.push(parseHostLine(line, lineNumber));
  }

  if (hosts.length === 0) throw new Error(`No hosts found in ${hostsPath}`);
  return hosts;
}

export function parseHostLine(line, lineNumber = 0) {
  const parts = line.split(',').map((part) => part.trim()).filter(Boolean);
  const [target, csvUser, csvPort, csvPrivateKey] = parts;
  const match = target.match(/^(?:(?<user>[^@\s]+)@)?(?<host>\[[^\]]+\]|[^:\s]+)(?::(?<port>\d+))?$/);
  if (!match) throw new Error(`Invalid host entry on line ${lineNumber}: ${line}`);

  const host = match.groups.host.replace(/^\[|\]$/g, '');
  const username = match.groups.user || csvUser || process.env.SSH_BLAST_USER || os.userInfo().username;
  const port = Number.parseInt(match.groups.port || csvPort || process.env.SSH_BLAST_PORT || '22', 10);
  if (!Number.isFinite(port) || port < 1 || port > 65535) throw new Error(`Invalid port on line ${lineNumber}: ${line}`);

  const privateKeyPath = expandPath(csvPrivateKey || process.env.SSH_BLAST_KEY || process.env.SSH_PRIVATE_KEY || '');
  return {
    id: `${username}@${host}:${port}`,
    host,
    port,
    username,
    password: process.env.SSH_BLAST_PASSWORD || undefined,
    privateKeyPath: privateKeyPath || undefined,
    readyTimeout: Number.parseInt(process.env.SSH_BLAST_READY_TIMEOUT || '20000', 10)
  };
}

export function maskHostAuth(host) {
  return {
    id: host.id,
    host: host.host,
    port: host.port,
    username: host.username,
    auth: host.privateKeyPath ? 'privateKey' : host.password ? 'password' : 'agent/default'
  };
}

export async function buildSshConfig(host) {
  const config = {
    host: host.host,
    port: host.port,
    username: host.username,
    readyTimeout: host.readyTimeout,
    agent: process.env.SSH_AUTH_SOCK
  };

  if (host.password) config.password = host.password;
  if (host.privateKeyPath) config.privateKey = await fs.readFile(host.privateKeyPath, 'utf8');
  return config;
}

function stripComment(line) {
  const hash = line.indexOf('#');
  return hash === -1 ? line : line.slice(0, hash);
}

function normalizePositiveInteger(value, name, fallback) {
  const parsed = Number.parseInt(value ?? fallback, 10);
  if (!Number.isFinite(parsed) || parsed < 1) throw new Error(`${name} must be a positive integer`);
  return parsed;
}

function normalizeNonNegativeInteger(value, name, fallback) {
  const parsed = Number.parseInt(value ?? fallback, 10);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${name} must be a non-negative integer`);
  return parsed;
}

function expandPath(value) {
  if (!value) return value;
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2));
  return path.resolve(value);
}
