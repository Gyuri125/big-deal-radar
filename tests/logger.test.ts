import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  budapestLogDate,
  createLogger,
  redactSecrets,
  rotateLogs,
} from '../src/utils/logger';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdr-logger-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  delete process.env.LOG_ALLOW_IN_TEST;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('redactSecrets', () => {
  it('maszkolja a Discord webhookot, Telegram tokent és Bearer tokent', () => {
    const webhook = [
      'https://discord.com/api/webhooks/',
      '123456789012345678',
      '/',
      'abcdefghijklmnopqrstuvwxyz123456',
    ].join('');
    const telegram = ['123456789', ':', 'AAH_abcdefghijklmnopqrstuvwxyz12345'].join('');
    const input = `Hiba: ${webhook} és ${telegram} valamint Bearer secretTokenValue1234567890`;

    const clean = redactSecrets(input);
    expect(clean).not.toContain('abcdefghijklmnopqrstuvwxyz');
    expect(clean).not.toContain('secretTokenValue1234567890');
    expect(clean).toContain('https://discord.com/api/webhooks/[REDACTED]');
    expect(clean).toContain('[REDACTED_TELEGRAM_TOKEN]');
    expect(clean).toContain('Bearer [REDACTED]');
  });
});

describe('budapestLogDate', () => {
  it('budapesti időzónában számolja a logfájl napját', () => {
    expect(budapestLogDate(new Date('2026-07-15T22:30:00Z'))).toBe('2026-07-16');
    expect(budapestLogDate(new Date('2026-01-15T22:30:00Z'))).toBe('2026-01-15');
  });
});

describe('rotateLogs', () => {
  it('törli a 30 napnál régebbi logokat, de meghagyja a frisseket és az idegen fájlokat', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'radar-2026-10-01.log'), 'old', 'utf8');
    fs.writeFileSync(path.join(dir, 'events-2026-10-01.jsonl'), '{}', 'utf8');
    fs.writeFileSync(path.join(dir, 'daily-2026-10-01.log'), 'old', 'utf8');
    fs.writeFileSync(path.join(dir, 'radar-2026-12-10.log'), 'new', 'utf8');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep', 'utf8');

    const removed = rotateLogs(dir, 30, new Date('2026-12-16T10:00:00Z'));
    expect(removed).toBe(3);
    expect(fs.readdirSync(dir).sort()).toEqual(['notes.txt', 'radar-2026-12-10.log']);
  });
});

describe('createLogger', () => {
  it('szöveges és strukturált JSONL logot is ír maszkolt adatokkal', () => {
    const root = makeTempDir();
    process.env.LOG_ALLOW_IN_TEST = '1';

    const log = createLogger('test-comp', root);
    const elapsed = log.startTimer();
    const fakeWebhook = [
      'https://discord.com/api/webhooks/',
      '123456789',
      '/',
      'supersecrettoken1234567890',
    ].join('');
    log.info(`Teszt ${fakeWebhook}`, { ok: true });
    expect(elapsed()).toBeGreaterThanOrEqual(0);

    const day = budapestLogDate();
    const textLog = fs.readFileSync(
      path.join(root, 'logs', `radar-${day}.log`),
      'utf8'
    );
    const jsonlLog = fs.readFileSync(
      path.join(root, 'logs', `events-${day}.jsonl`),
      'utf8'
    );

    expect(textLog).toContain('[test-comp]');
    expect(textLog).toContain('[REDACTED]');
    expect(textLog).not.toContain('supersecrettoken');

    const parsed = JSON.parse(jsonlLog.trim()) as {
      component: string;
      level: string;
      message: string;
      runId: string;
      meta?: { ok: boolean };
    };
    expect(parsed.component).toBe('test-comp');
    expect(parsed.level).toBe('info');
    expect(parsed.runId).toMatch(/^[a-f0-9]{8}$/);
    expect(parsed.message).toContain('[REDACTED]');
    expect(parsed.meta).toEqual({ ok: true });
  });
});
