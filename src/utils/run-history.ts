import fs from 'node:fs';
import path from 'node:path';
import { getRunId, redactSecrets } from './logger';

export type RunKind = 'daily' | 'link-check' | 'source-monitor';
export type RunStatus = 'ok' | 'warn' | 'error';

export interface RunHistoryEntry {
  id: string;
  kind: RunKind;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  source: string;
  status: RunStatus;
  summary: string;
  metrics?: Record<string, number | string | boolean>;
}

export interface RunHistoryFile {
  updated_at: string;
  entries: RunHistoryEntry[];
}

const HISTORY_RELATIVE_PATH = path.join('data', 'run-history.json');
const DEFAULT_MAX_ENTRIES = 30;

export function readRunHistory(root = process.cwd()): RunHistoryFile {
  const filePath = path.join(root, HISTORY_RELATIVE_PATH);
  if (!fs.existsSync(filePath)) {
    return { updated_at: '', entries: [] };
  }

  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, 'utf8')
    ) as Partial<RunHistoryFile>;
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries.filter(
          (item): item is RunHistoryEntry =>
            Boolean(item && typeof item === 'object' && typeof item.kind === 'string')
        )
      : [];
    return {
      updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : '',
      entries,
    };
  } catch {
    return { updated_at: '', entries: [] };
  }
}

export function recordRunHistory(
  entry: Omit<RunHistoryEntry, 'id'> & { id?: string },
  root = process.cwd(),
  maxEntries = DEFAULT_MAX_ENTRIES
): RunHistoryFile {
  const current = readRunHistory(root);
  const cleanEntry: RunHistoryEntry = {
    ...entry,
    id: entry.id ?? `${entry.kind}-${getRunId()}`,
    summary: redactSecrets(entry.summary),
  };

  const next: RunHistoryFile = {
    updated_at: cleanEntry.finished_at,
    entries: [cleanEntry, ...current.entries].slice(0, maxEntries),
  };

  const filePath = path.join(root, HISTORY_RELATIVE_PATH);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

export function formatStepSummaryMarkdown(
  title: string,
  rows: Array<[string, string | number]>,
  notes: string[] = []
): string {
  const lines: string[] = [
    `## ${title}`,
    '',
    '| Mutató | Érték |',
    '|---|---|',
    ...rows.map(([key, value]) => `| ${key} | ${String(value)} |`),
  ];

  if (notes.length > 0) {
    lines.push('', ...notes.map((note) => `- ${redactSecrets(note)}`));
  }

  return `${lines.join('\n')}\n\n`;
}

export function writeStepSummary(markdown: string): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;

  try {
    fs.appendFileSync(summaryPath, markdown, 'utf8');
  } catch {
    // A GitHub Actions Step Summary hibája ne akassza meg a futást.
  }
}
