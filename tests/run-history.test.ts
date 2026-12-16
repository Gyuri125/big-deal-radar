import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  formatStepSummaryMarkdown,
  readRunHistory,
  recordRunHistory,
} from '../src/utils/run-history';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdr-history-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('run-history', () => {
  it('legújabb elöl tárol, limitálja a darabszámot és maszkolja a titkokat', () => {
    const root = makeTempDir();

    recordRunHistory(
      {
        id: 'run-1',
        kind: 'daily',
        started_at: '2026-12-15T07:00:00Z',
        finished_at: '2026-12-15T07:00:10Z',
        duration_ms: 10000,
        source: 'github-actions',
        status: 'ok',
        summary: 'Első futás',
      },
      root,
      2
    );

    recordRunHistory(
      {
        id: 'run-2',
        kind: 'link-check',
        started_at: '2026-12-15T08:00:00Z',
        finished_at: '2026-12-15T08:00:25Z',
        duration_ms: 25000,
        source: 'github-actions',
        status: 'warn',
        summary: [
          'Webhook: https://discord.com/api/webhooks/',
          '123456789',
          '/',
          'secretvalue12345678901234',
        ].join(''),
      },
      root,
      2
    );

    recordRunHistory(
      {
        id: 'run-3',
        kind: 'source-monitor',
        started_at: '2026-12-16T08:00:00Z',
        finished_at: '2026-12-16T08:00:12Z',
        duration_ms: 12000,
        source: 'github-actions',
        status: 'ok',
        summary: 'Harmadik futás',
      },
      root,
      2
    );

    const history = readRunHistory(root);
    expect(history.entries).toHaveLength(2);
    expect(history.entries[0].id).toBe('run-3');
    expect(history.entries[1].id).toBe('run-2');
    expect(history.entries[1].summary).toContain('[REDACTED]');
    expect(history.entries[1].summary).not.toContain('secretvalue');
  });

  it('táblázatos GitHub Step Summary markdown-t generál', () => {
    const md = formatStepSummaryMarkdown(
      'Teszt összefoglaló',
      [
        ['Összes', 106],
        ['Hiba', 0],
      ],
      ['Minden rendben.']
    );

    expect(md).toContain('## Teszt összefoglaló');
    expect(md).toContain('| Összes | 106 |');
    expect(md).toContain('- Minden rendben.');
  });
});
