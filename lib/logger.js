/**
 * Append-only NDJSON audit logger.
 *
 * The log is intentionally simple: each operation writes one JSON object per
 * line with a timestamp. NDJSON is easy to grep, stream, and import elsewhere.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

export function createAuditLogger(logPath) {
  return {
    async write(event) {
      await fs.mkdir(path.dirname(logPath), { recursive: true });
      const record = { timestamp: new Date().toISOString(), ...event };
      await fs.appendFile(logPath, `${JSON.stringify(record)}\n`, 'utf8');
    }
  };
}
