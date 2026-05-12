/**
 * SSH execution engine.
 *
 * BlastExecutor exposes high-level methods for running commands and checking
 * connections. Internally it uses a small semaphore-style concurrency limiter,
 * ssh2 Client instances, timeout guards, and EventEmitter streaming events.
 */

import { EventEmitter } from 'node:events';
import { Client } from 'ssh2';
import { buildSshConfig } from './config.js';

export class BlastExecutor extends EventEmitter {
  constructor({ concurrency = 10, timeoutMs = 30000, globalTimeoutMs = 0 } = {}) {
    super();
    this.concurrency = concurrency;
    this.timeoutMs = timeoutMs;
    this.globalTimeoutMs = globalTimeoutMs;
  }

  async runCommand(hosts, command) {
    return this.#runWithOptionalGlobalTimeout(hosts, (host) => this.#executeOnHost(host, command));
  }

  async checkConnections(hosts) {
    return this.#runWithOptionalGlobalTimeout(hosts, (host) => this.#checkHost(host));
  }

  async #runWithOptionalGlobalTimeout(hosts, taskFactory) {
    const work = runWithConcurrency(hosts, this.concurrency, taskFactory);
    if (!this.globalTimeoutMs) return work;

    const timeout = new Promise((resolve) => {
      setTimeout(() => {
        resolve(hosts.map((host) => ({
          host: host.id,
          status: 'global-timeout',
          exitCode: null,
          durationMs: this.globalTimeoutMs,
          stdout: '',
          stderr: `Global timeout reached after ${this.globalTimeoutMs}ms`,
          snippet: ''
        })));
      }, this.globalTimeoutMs).unref();
    });

    return Promise.race([work, timeout]);
  }

  async #executeOnHost(host, command) {
    const started = Date.now();
    const result = createBaseResult(host);

    return new Promise(async (resolve) => {
      const conn = new Client();
      let settled = false;
      let stdout = '';
      let stderr = '';

      const settle = (patch) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        conn.end();
        const durationMs = Date.now() - started;
        resolve({
          ...result,
          ...patch,
          durationMs,
          stdout,
          stderr,
          snippet: compactSnippet(stdout || stderr)
        });
      };

      const timer = setTimeout(() => {
        settle({ status: 'timeout', exitCode: null, stderr: `${stderr}\nTimed out after ${this.timeoutMs}ms`.trim() });
      }, this.timeoutMs);

      try {
        const sshConfig = await buildSshConfig(host);
        conn
          .on('ready', () => {
            conn.exec(command, (err, stream) => {
              if (err) return settle({ status: 'failed', exitCode: null, stderr: err.message });

              stream
                .on('close', (code, signal) => {
                  const status = code === 0 ? 'success' : 'failed';
                  settle({ status, exitCode: code ?? null, signal: signal || null });
                })
                .on('data', (chunk) => {
                  const text = chunk.toString();
                  stdout += text;
                  this.emit('stream', { host: host.id, stream: 'stdout', text });
                });

              stream.stderr.on('data', (chunk) => {
                const text = chunk.toString();
                stderr += text;
                this.emit('stream', { host: host.id, stream: 'stderr', text });
              });
            });
          })
          .on('error', (err) => settle({ status: 'failed', exitCode: null, stderr: err.message }))
          .connect(sshConfig);
      } catch (error) {
        settle({ status: 'failed', exitCode: null, stderr: error.message });
      }
    });
  }

  async #checkHost(host) {
    const started = Date.now();
    const result = createBaseResult(host);

    return new Promise(async (resolve) => {
      const conn = new Client();
      let settled = false;
      const settle = (patch) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        conn.end();
        resolve({ ...result, ...patch, durationMs: Date.now() - started, snippet: patch.stderr || 'SSH handshake OK' });
      };

      const timer = setTimeout(() => {
        settle({ status: 'timeout', exitCode: null, stderr: `Timed out after ${this.timeoutMs}ms` });
      }, this.timeoutMs);

      try {
        const sshConfig = await buildSshConfig(host);
        conn
          .on('ready', () => settle({ status: 'success', exitCode: 0, stdout: 'SSH handshake OK', stderr: '' }))
          .on('error', (err) => settle({ status: 'failed', exitCode: null, stdout: '', stderr: err.message }))
          .connect(sshConfig);
      } catch (error) {
        settle({ status: 'failed', exitCode: null, stdout: '', stderr: error.message });
      }
    });
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function next() {
    const index = cursor;
    cursor += 1;
    if (index >= items.length) return;
    results[index] = await worker(items[index], index);
    await next();
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => next());
  await Promise.all(workers);
  return results;
}

function createBaseResult(host) {
  return { host: host.id, status: 'pending', exitCode: null, durationMs: 0, stdout: '', stderr: '', snippet: '' };
}

function compactSnippet(text, maxLength = 120) {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  return compact.length > maxLength ? `${compact.slice(0, maxLength - 1)}…` : compact;
}
