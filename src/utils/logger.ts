import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEvent {
  ts: string;
  level: LogLevel;
  component: string;
  runId: string;
  message: string;
  meta?: unknown;
}

export interface Logger {
  readonly component: string;
  readonly runId: string;
  debug: (message: string, meta?: unknown) => void;
  info: (message: string, meta?: unknown) => void;
  warn: (message: string, meta?: unknown) => void;
  error: (message: string, meta?: unknown) => void;
  startTimer: () => () => number;
}

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const PROCESS_RUN_ID = crypto.randomBytes(4).toString('hex');
let rotationDone = false;

const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  {
    regex: /https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d{6,}\/[\w-]+/gi,
    replacement: 'https://discord.com/api/webhooks/[REDACTED]',
  },
  {
    regex: /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/g,
    replacement: '[REDACTED_TELEGRAM_TOKEN]',
  },
  {
    regex: /\b(Bearer|Token)\s+[A-Za-z0-9._-]{16,}\b/gi,
    replacement: '$1 [REDACTED]',
  },
];

const SECRET_ENV_KEYS = [
  'DISCORD_WEBHOOK_URL',
  'TELEGRAM_BOT_TOKEN',
  'GH_TOKEN',
  'GITHUB_TOKEN',
];

function configuredLevel(): LogLevel {
  const rawLevel = (process.env.LOG_LEVEL ?? 'info').toLowerCase();
  return rawLevel in LEVELS ? (rawLevel as LogLevel) : 'info';
}

function retentionDays(): number {
  const raw = Number(process.env.LOG_RETENTION_DAYS ?? '30');
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 30;
}

export function budapestLogDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const get = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? '00';

  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function redactSecrets(value: string): string {
  let clean = value;

  for (const { regex, replacement } of SECRET_PATTERNS) {
    clean = clean.replace(regex, replacement);
  }

  for (const key of SECRET_ENV_KEYS) {
    const secret = process.env[key];
    if (secret && secret.length >= 12 && clean.includes(secret)) {
      clean = clean.split(secret).join(`[REDACTED_${key}]`);
    }
  }

  return clean;
}

function sanitizeMeta(meta: unknown): unknown {
  if (meta === undefined) return undefined;
  if (meta instanceof Error) {
    return {
      name: meta.name,
      message: redactSecrets(meta.message),
    };
  }
  if (typeof meta === 'string') {
    return redactSecrets(meta);
  }
  try {
    return JSON.parse(redactSecrets(JSON.stringify(meta)));
  } catch {
    return String(meta);
  }
}

function formatMeta(meta: unknown): string {
  if (meta === undefined) return '';
  if (meta instanceof Error) {
    return ` ${meta.name}: ${redactSecrets(meta.message)}`;
  }
  try {
    return ` ${redactSecrets(JSON.stringify(meta))}`;
  } catch {
    return '';
  }
}

export function rotateLogs(
  dir: string,
  maxAgeDays = retentionDays(),
  now = new Date()
): number {
  if (!fs.existsSync(dir)) return 0;

  const cutoffMs = now.getTime() - maxAgeDays * 86_400_000;
  let removed = 0;

  for (const entry of fs.readdirSync(dir)) {
    const match = entry.match(/^(?:radar|daily|events)-(\d{4}-\d{2}-\d{2})\.(?:log|jsonl)$/);
    if (!match) continue;
    const fileDate = new Date(`${match[1]}T12:00:00Z`).getTime();
    if (Number.isNaN(fileDate) || fileDate >= cutoffMs) continue;

    try {
      fs.unlinkSync(path.join(dir, entry));
      removed += 1;
    } catch {
      // Nem blokkoljuk a futást, ha egy régi log nem törölhető.
    }
  }

  return removed;
}

function shouldLog(level: LogLevel): boolean {
  return LEVELS[level] >= LEVELS[configuredLevel()];
}

function writeLogFiles(
  line: string,
  event: StructuredLogEvent,
  now: Date,
  root = process.cwd()
): void {
  if (process.env.VITEST && process.env.LOG_ALLOW_IN_TEST !== '1') return;
  if (process.env.LOG_TO_FILE === '0') return;

  const logDir = path.resolve(root, 'logs');
  const day = budapestLogDate(now);
  const textPath = path.join(logDir, `radar-${day}.log`);
  const jsonlPath = path.join(logDir, `events-${day}.jsonl`);

  try {
    fs.mkdirSync(logDir, { recursive: true });
    if (!rotationDone) {
      rotationDone = true;
      rotateLogs(logDir, retentionDays(), now);
    }
    fs.appendFileSync(textPath, `${line}\n`, 'utf8');
    fs.appendFileSync(jsonlPath, `${JSON.stringify(event)}\n`, 'utf8');
  } catch {
    // A logírás hibája ne borítsa a pipeline-t.
  }
}

export function getRunId(): string {
  return PROCESS_RUN_ID;
}

export function createLogger(component: string, root = process.cwd()): Logger {
  const emit = (level: LogLevel, message: string, meta?: unknown): void => {
    if (!shouldLog(level)) return;

    const now = new Date();
    const ts = now.toISOString();
    const cleanMessage = redactSecrets(message);
    const line = `[${ts}] ${level.toUpperCase().padEnd(5)} [${component}] ${cleanMessage}${formatMeta(meta)}`;

    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }

    const sanitizedMeta = sanitizeMeta(meta);
    const event: StructuredLogEvent = {
      ts,
      level,
      component,
      runId: PROCESS_RUN_ID,
      message: cleanMessage,
      ...(sanitizedMeta !== undefined ? { meta: sanitizedMeta } : {}),
    };

    writeLogFiles(line, event, now, root);
  };

  return {
    component,
    runId: PROCESS_RUN_ID,
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
    startTimer: () => {
      const started = Date.now();
      return () => Math.max(0, Date.now() - started);
    },
  };
}

export const logger = createLogger('app');
