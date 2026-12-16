import fs from 'node:fs';
import path from 'node:path';
import type { Deal, DealSource } from '../src/types';
import {
  classifyLinkStatus,
  summarizeLinkStatuses,
  TRANSIENT_HTTP_STATUSES,
} from '../src/utils/link-status';
import { createLogger } from '../src/utils/logger';
import {
  formatStepSummaryMarkdown,
  recordRunHistory,
  writeStepSummary,
} from '../src/utils/run-history';

const log = createLogger('links');

interface LinkCheck {
  url: string;
  status: number | 'ERR';
  finalUrl?: string;
  error?: string;
  deals: string[];
}

const root = process.cwd();
const dealsPath = path.join(root, 'data', 'deals.json');

function loadDeals(): Deal[] {
  if (!fs.existsSync(dealsPath)) {
    throw new Error('Nincs data/deals.json – futtasd: npm run import');
  }
  return JSON.parse(fs.readFileSync(dealsPath, 'utf8')) as Deal[];
}

function collectLinks(deals: Deal[]): Map<string, Set<string>> {
  const links = new Map<string, Set<string>>();

  const add = (source: DealSource, deal: Deal) => {
    if (!links.has(source.url)) links.set(source.url, new Set());
    links.get(source.url)!.add(deal.title);
  };

  for (const deal of deals) {
    for (const source of deal.sources) add(source, deal);
    if (deal.source_url) {
      add({ label: 'Forrás', url: deal.source_url, type: 'official' }, deal);
    }
    if (deal.booking_url) {
      add(
        { label: 'Jegyvásárlás', url: deal.booking_url, type: 'ticket' },
        deal
      );
    }
  }

  return links;
}

function describeFetchError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);

  const cause = error.cause;
  if (cause instanceof Error && cause.message) {
    return `${error.message}: ${cause.message}`;
  }
  if (cause && typeof cause === 'object' && 'code' in cause) {
    return `${error.message}: ${String(cause.code)}`;
  }
  return error.message;
}

async function checkOne(url: string, dealTitles: string[]): Promise<LinkCheck> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(25_000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (
        TRANSIENT_HTTP_STATUSES.has(response.status) &&
        attempt < maxAttempts
      ) {
        // Átmeneti 502/503/504 szerverhiba esetén növekvő várakozással újrapróbáljuk.
        await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
        continue;
      }

      return {
        url,
        status: response.status,
        finalUrl: response.url,
        deals: dealTitles,
      };
    } catch (error) {
      if (attempt === maxAttempts) {
        return {
          url,
          status: 'ERR',
          error: describeFetchError(error),
          deals: dealTitles,
        };
      }

      // Átmeneti hálózati hiba esetén növekvő várakozással újrapróbáljuk.
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }

  return {
    url,
    status: 'ERR',
    error: 'Ismeretlen hiba',
    deals: dealTitles,
  };
}

async function main(): Promise<void> {
  const startedAt = new Date();
  const elapsed = log.startTimer();
  const deals = loadDeals();
  const links = collectLinks(deals);
  const entries = [...links.entries()];
  log.info(`Linkellenőrzés indul (${entries.length} egyedi link).`);
  const results: LinkCheck[] = [];
  let index = 0;
  const concurrency = 8;

  async function worker() {
    while (index < entries.length) {
      const [url, titles] = entries[index++];
      results.push(await checkOne(url, [...titles]));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));

  const counts = summarizeLinkStatuses(results);
  const blocked = results.filter(
    (result) => classifyLinkStatus(result.status, result.error) === 'blocked'
  );
  const failed = results.filter(
    (result) => classifyLinkStatus(result.status, result.error) === 'failed'
  );
  const unreachable = results.filter(
    (result) => classifyLinkStatus(result.status, result.error) === 'unreachable'
  );
  const redirected = results.filter(
    (result) =>
      result.finalUrl &&
      result.finalUrl.replace(/\/$/, '') !== result.url.replace(/\/$/, '')
  );

  const statusFile = {
    checked_at: new Date().toISOString(),
    total: results.length,
    ok: counts.ok,
    redirected: redirected.length,
    blocked: counts.blocked,
    failed: counts.failed,
    unreachable: counts.unreachable,
    links: results
      .slice()
      .sort((a, b) => a.url.localeCompare(b.url))
      .map((result) => ({
        url: result.url,
        status: result.status,
        finalUrl: result.finalUrl ?? null,
        error: result.error ?? null,
        deals: result.deals,
      })),
  };

  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data', 'link-status.json'),
    `${JSON.stringify(statusFile, null, 2)}\n`,
    'utf8'
  );

  const durationMs = elapsed();
  const status =
    counts.failed > 0 ? 'error' : counts.unreachable > 0 ? 'warn' : 'ok';
  const summary = `${results.length} link · OK: ${counts.ok} · botblokk: ${counts.blocked} · elérhetetlen: ${counts.unreachable} · hiba: ${counts.failed}`;

  recordRunHistory({
    kind: 'link-check',
    started_at: startedAt.toISOString(),
    finished_at: new Date().toISOString(),
    duration_ms: durationMs,
    source: process.env.CI ? 'github-actions' : 'local',
    status,
    summary,
    metrics: {
      total: results.length,
      ok: counts.ok,
      redirected: redirected.length,
      blocked: counts.blocked,
      unreachable: counts.unreachable,
      failed: counts.failed,
    },
  });

  writeStepSummary(
    formatStepSummaryMarkdown(
      '🔗 Linkellenőrzés összefoglaló',
      [
        ['Ellenőrzött linkek', results.length],
        ['OK', counts.ok],
        ['Átirányítva', redirected.length],
        ['Botblokk', counts.blocked],
        ['Elérhetetlen (átmeneti)', counts.unreachable],
        ['Valódi hiba', counts.failed],
        ['Futásidő', `${Math.round(durationMs / 100) / 10} mp`],
      ],
      [
        ...failed.map(
          (item) =>
            `Hiba: [${item.status}] ${item.url}${item.error ? ` – ${item.error}` : ''} (${item.deals.join(', ')})`
        ),
        ...unreachable.map(
          (item) =>
            `Elérhetetlen: [${item.status}] ${item.url}${item.error ? ` – ${item.error}` : ''}`
        ),
      ]
    )
  );

  log.info(`🔗 ${summary} (${durationMs} ms)`);
  console.log(`↪️  Átirányítva: ${redirected.length}`);

  if (blocked.length > 0) {
    log.debug(`Botblokkolt oldalak (${blocked.length} db).`);
    console.log('\nBotblokkolt oldalak:');
    for (const result of blocked.sort((a, b) => a.url.localeCompare(b.url))) {
      console.log(`- [${result.status}] ${result.url}`);
    }
  }

  if (unreachable.length > 0) {
    log.warn(`Elérhetetlen linkek: ${unreachable.length} db (nem buktatják meg a workflow-t).`);
    console.log('\nElérhetetlen linkek (nem buktatják meg a workflow-t):');
    for (const result of unreachable.sort((a, b) =>
      a.url.localeCompare(b.url)
    )) {
      const prefix =
        typeof result.status === 'number' ? `[${result.status}] ` : '';
      console.log(
        `- ${prefix}${result.url}${result.error ? ` – ${result.error}` : ''}\n  Deale(k): ${result.deals.join(', ')}`
      );
    }
  }

  if (failed.length > 0) {
    log.error(`Hibás linkek: ${failed.length} db.`);
    console.log('\nHibás linkek:');
    for (const result of failed.sort((a, b) => a.url.localeCompare(b.url))) {
      console.log(
        `- [${result.status}] ${result.url}${
          result.error ? ` – ${result.error}` : ''
        }\n  Deale(k): ${result.deals.join(', ')}`
      );
    }
    process.exitCode = 1;
  }
}

main().catch((error) => {
  log.error('A linkellenőrzés hibával állt le.', error);
  process.exitCode = 1;
});
