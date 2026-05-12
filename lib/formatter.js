/**
 * Terminal and JSON formatting helpers.
 */

import chalk from 'chalk';

export function formatJson(payload) {
  return JSON.stringify(payload, null, 2);
}

export function printStreamEvent(event) {
  const label = event.stream === 'stderr' ? chalk.red(event.stream) : chalk.blue(event.stream);
  const prefix = chalk.dim(`[${event.host}]`) + ' ' + label + ' │ ';
  for (const line of event.text.split(/\r?\n/)) {
    if (line.length) console.log(prefix + line);
  }
}

export function formatHosts(hosts) {
  const rows = hosts.map((host) => ({
    Host: host.id,
    Address: host.host,
    Port: host.port,
    User: host.username,
    Auth: host.privateKeyPath ? 'privateKey' : host.password ? 'password' : 'agent/default'
  }));
  return formatTable(rows);
}

export function formatSummary(results) {
  const rows = results.map((result) => ({
    Host: result.host,
    Status: colorStatus(result.status),
    Exit: result.exitCode ?? '-',
    Duration: `${result.durationMs}ms`,
    Snippet: result.snippet || '-'
  }));

  const total = results.length;
  const ok = results.filter((result) => result.status === 'success' && result.exitCode === 0).length;
  const failed = total - ok;
  return `${formatTable(rows)}\n\n${chalk.bold('Summary:')} ${chalk.green(`${ok} ok`)} / ${failed ? chalk.red(`${failed} failed`) : chalk.green('0 failed')} / ${total} total`;
}

function colorStatus(status) {
  if (status === 'success') return chalk.green(status);
  if (status === 'timeout' || status === 'global-timeout') return chalk.yellow(status);
  return chalk.red(status);
}

function formatTable(rows) {
  if (!rows.length) return chalk.dim('(no rows)');
  const headers = Object.keys(rows[0]);
  const widths = Object.fromEntries(headers.map((header) => [header, header.length]));

  for (const row of rows) {
    for (const header of headers) widths[header] = Math.max(widths[header], stripAnsi(String(row[header])).length);
  }

  const line = headers.map((header) => '─'.repeat(widths[header])).join('─┼─');
  const headerRow = headers.map((header) => chalk.bold(pad(header, widths[header]))).join(' │ ');
  const body = rows.map((row) => headers.map((header) => pad(String(row[header]), widths[header])).join(' │ '));
  return [headerRow, line, ...body].join('\n');
}

function pad(value, width) {
  const visible = stripAnsi(value).length;
  return value + ' '.repeat(Math.max(0, width - visible));
}

function stripAnsi(value) {
  return value.replace(/\u001b\[[0-9;]*m/g, '');
}
