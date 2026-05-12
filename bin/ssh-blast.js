#!/usr/bin/env node

/**
 * ssh-blast CLI entry point.
 *
 * This file wires commander commands to the library modules. The heavy lifting
 * lives in lib/config.js, lib/executor.js, lib/formatter.js, and lib/logger.js
 * so the CLI remains small, readable, and testable.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import dotenv from 'dotenv';
import { loadHosts, resolveRuntimeConfig, maskHostAuth } from '../lib/config.js';
import { BlastExecutor } from '../lib/executor.js';
import { formatHosts, formatJson, formatSummary, printStreamEvent } from '../lib/formatter.js';
import { createAuditLogger } from '../lib/logger.js';

dotenv.config();

const banner = String.raw`
          __         __     __          __ 
   _____ / /_  _____/ /_   / /_  ____ _/ /_
  / ___// __ \/ ___/ __ \ / __ \/ __ \/ __/
 (__  )/ / / (__  ) / / // /_/ / /_/ / /_  
/____//_/ /_/____/_/ /_//_.___/\__,_/\__/  

Parallel SSH command executor
`;

const program = new Command();

program
  .name('ssh-blast')
  .description('Run the same SSH command across many hosts in parallel.')
  .version('1.0.0')
  .option('-H, --hosts <file>', 'hosts file path', process.env.SSH_BLAST_HOSTS || './hosts.txt')
  .option('-c, --concurrency <n>', 'maximum concurrent SSH connections', parseInteger, process.env.SSH_BLAST_CONCURRENCY || 10)
  .option('-t, --timeout <ms>', 'per-host timeout in milliseconds', parseInteger, process.env.SSH_BLAST_TIMEOUT || 30000)
  .option('-g, --global-timeout <ms>', 'global timeout in milliseconds for the whole run', parseInteger, process.env.SSH_BLAST_GLOBAL_TIMEOUT || 0)
  .option('--json', 'print machine-readable JSON only')
  .option('--dry-run', 'show what would happen without opening SSH connections')
  .option('--log <file>', 'audit log path', process.env.SSH_BLAST_LOG || './log/ssh-blast.log')
  .showHelpAfterError();

program
  .command('run')
  .description('Run a command across all configured hosts.')
  .argument('<command...>', 'remote command to execute; quote it for shell pipelines')
  .action(async (commandParts) => {
    const options = program.opts();
    const command = commandParts.join(' ');
    await withFailureHandling(async () => {
      if (!options.json) process.stdout.write(chalk.cyan(banner));
      const config = await resolveRuntimeConfig(options);
      const logger = createAuditLogger(config.logPath);
      const hosts = await loadHosts(config.hostsPath);

      if (options.dryRun) {
        const dryRun = {
          mode: 'dry-run',
          command,
          config: config.publicConfig,
          hosts: hosts.map(maskHostAuth)
        };
        await logger.write({ type: 'dry-run', command, hosts: dryRun.hosts });
        printPayload(dryRun, options.json, () => {
          console.log(chalk.yellow('Dry run: no SSH connections were opened.'));
          console.log(formatHosts(hosts));
          console.log(chalk.dim(`Command: ${command}`));
        });
        return;
      }

      const executor = new BlastExecutor({ concurrency: config.concurrency, timeoutMs: config.timeout, globalTimeoutMs: config.globalTimeout });
      executor.on('stream', (event) => {
        if (!options.json) printStreamEvent(event);
      });

      const startedAt = new Date().toISOString();
      await logger.write({ type: 'run:start', command, startedAt, hosts: hosts.map(maskHostAuth) });
      const results = await executor.runCommand(hosts, command);
      const finishedAt = new Date().toISOString();
      const payload = { command, startedAt, finishedAt, results };
      await logger.write({ type: 'run:finish', ...payload });

      printPayload(payload, options.json, () => console.log(formatSummary(results)));
      const failed = results.some((result) => result.status !== 'success' || result.exitCode !== 0);
      process.exitCode = failed ? 1 : 0;
    });
  });

program
  .command('check')
  .description('Check SSH connectivity for every configured host.')
  .action(async () => {
    const options = program.opts();
    await withFailureHandling(async () => {
      if (!options.json) process.stdout.write(chalk.cyan(banner));
      const config = await resolveRuntimeConfig(options);
      const logger = createAuditLogger(config.logPath);
      const hosts = await loadHosts(config.hostsPath);

      if (options.dryRun) {
        const dryRun = { mode: 'dry-run', check: true, config: config.publicConfig, hosts: hosts.map(maskHostAuth) };
        await logger.write({ type: 'check:dry-run', hosts: dryRun.hosts });
        printPayload(dryRun, options.json, () => {
          console.log(chalk.yellow('Dry run: no SSH handshakes were attempted.'));
          console.log(formatHosts(hosts));
        });
        return;
      }

      const executor = new BlastExecutor({ concurrency: config.concurrency, timeoutMs: config.timeout, globalTimeoutMs: config.globalTimeout });
      const startedAt = new Date().toISOString();
      await logger.write({ type: 'check:start', startedAt, hosts: hosts.map(maskHostAuth) });
      const results = await executor.checkConnections(hosts);
      const finishedAt = new Date().toISOString();
      const payload = { startedAt, finishedAt, results };
      await logger.write({ type: 'check:finish', ...payload });

      printPayload(payload, options.json, () => console.log(formatSummary(results)));
      process.exitCode = results.some((result) => result.status !== 'success') ? 1 : 0;
    });
  });

program
  .command('hosts')
  .description('List configured hosts after parsing the hosts file.')
  .action(async () => {
    const options = program.opts();
    await withFailureHandling(async () => {
      const config = await resolveRuntimeConfig(options);
      const hosts = await loadHosts(config.hostsPath);
      const payload = { hosts: hosts.map(maskHostAuth), count: hosts.length, hostsPath: config.hostsPath };
      printPayload(payload, options.json, () => console.log(formatHosts(hosts)));
    });
  });

function parseInteger(value) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Expected a non-negative integer, received: ${value}`);
  return parsed;
}

function printPayload(payload, asJson, printer) {
  if (asJson) {
    console.log(formatJson(payload));
    return;
  }
  printer();
}

async function withFailureHandling(fn) {
  try {
    await fn();
  } catch (error) {
    console.error(chalk.red(`ssh-blast: ${error.message}`));
    if (process.env.DEBUG) console.error(error);
    process.exitCode = 1;
  }
}

program.parseAsync(process.argv);
