import fs from 'node:fs';
import path from 'node:path';
import type { StructuredLogEvent } from '../src/utils/logger';
import { readRunHistory } from '../src/utils/run-history';

interface Options {
  historyOnly: boolean;
  errorsOnly: boolean;
  component: string | null;
  date: string | null;
  limit: number;
}

function parseOptions(args: string[]): Options {
  let historyOnly = false;
  let errorsOnly = false;
  let component: string | null = null;
  let date: string | null = null;
  let limit = 30;

  for (const arg of args) {
    if (arg === '--history') historyOnly = true;
    else if (arg === '--errors') errorsOnly = true;
    else if (arg.startsWith('--component=')) {
      component = arg.slice('--component='.length).trim() || null;
    } else if (arg.startsWith('--date=')) {
      date = arg.slice('--date='.length).trim() || null;
    } else if (arg.startsWith('--limit=')) {
      const parsed = Number(arg.slice('--limit='.length));
      if (Number.isFinite(parsed) && parsed > 0) limit = Math.floor(parsed);
    }
  }

  return { historyOnly, errorsOnly, component, date, limit };
}

function formatDuration(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function printHistory(limit: number): void {
  const history = readRunHistory();
  console.log('\n📊 Futásnapló (data/run-history.json)\n');

  if (history.entries.length === 0) {
    console.log('  Még nincs rögzített futás a data/run-history.json fájlban.');
    return;
  }

  for (const entry of history.entries.slice(0, limit)) {
    const icon =
      entry.status === 'ok' ? '✅' : entry.status === 'warn' ? '⚠️' : '❌';
    const when = new Date(entry.finished_at).toLocaleString('hu-HU', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
    console.log(
      `  ${icon} [${entry.kind}] ${when} (${entry.source}, ${formatDuration(entry.duration_ms)})`
    );
    console.log(`     ${entry.summary}`);
  }
}

function readJsonlEvents(filePath: string): StructuredLogEvent[] {
  const events: StructuredLogEvent[] = [];
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      events.push(JSON.parse(line) as StructuredLogEvent);
    } catch {
      // Sérült sor kihagyása.
    }
  }
  return events;
}

function printFileLogs(options: Options): void {
  const logsDir = path.resolve(process.cwd(), 'logs');
  console.log('\n📜 Strukturált logok (logs/)\n');

  if (!fs.existsSync(logsDir)) {
    console.log('  A logs/ mappa még nem létezik.');
    return;
  }

  const allFiles = fs.readdirSync(logsDir).sort();
  const jsonlFiles = allFiles.filter((file) =>
    /^events-\d{4}-\d{2}-\d{2}\.jsonl$/.test(file)
  );

  const selectedFiles = options.date
    ? jsonlFiles.filter((file) => file === `events-${options.date}.jsonl`)
    : jsonlFiles.slice(-3);

  if (selectedFiles.length === 0) {
    const textFiles = allFiles.filter((file) => file.endsWith('.log'));
    if (textFiles.length === 0) {
      console.log('  Nincs logfájl.');
      return;
    }
    const latest = textFiles[textFiles.length - 1];
    console.log(`  Csak régi szöveges log található: logs/${latest}`);
    const lines = fs
      .readFileSync(path.join(logsDir, latest), 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((line) => !options.errorsOnly || /WARN|ERROR/.test(line))
      .slice(-options.limit);
    for (const line of lines) console.log(`  ${line}`);
    return;
  }

  let events: StructuredLogEvent[] = [];
  for (const file of selectedFiles) {
    events = events.concat(readJsonlEvents(path.join(logsDir, file)));
  }

  if (options.errorsOnly) {
    events = events.filter(
      (event) => event.level === 'warn' || event.level === 'error'
    );
  }
  if (options.component) {
    events = events.filter((event) => event.component === options.component);
  }

  const shown = events.slice(-options.limit);
  if (shown.length === 0) {
    console.log('  Nincs a szűrésnek megfelelő logbejegyzés.');
    return;
  }

  for (const event of shown) {
    const level = event.level.toUpperCase().padEnd(5);
    const meta = event.meta !== undefined ? ` ${JSON.stringify(event.meta)}` : '';
    console.log(
      `  [${event.ts}] ${level} [${event.component}#${event.runId}] ${event.message}${meta}`
    );
  }
}

function main(): void {
  const options = parseOptions(process.argv.slice(2));
  printHistory(options.historyOnly ? options.limit : Math.min(10, options.limit));
  if (!options.historyOnly) {
    printFileLogs(options);
  }
  console.log('');
}

main();
