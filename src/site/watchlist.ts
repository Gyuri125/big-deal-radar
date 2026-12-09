export type Priority = 0 | 1 | 2 | 3;

export interface WatchEntry {
  id: string;
  priority: Priority;
  addedAt: string;
}

export type Watchlist = Record<string, WatchEntry>;

const STORAGE_KEY = 'big-deal-radar-watchlist-v1';

function isValidPriority(value: unknown): value is Priority {
  return value === 1 || value === 2 || value === 3;
}

export function loadWatchlist(): Watchlist {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Watchlist;
  } catch {
    return {};
  }
}

export function saveWatchlist(watchlist: Watchlist): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(watchlist));
  } catch {
    // Ha a böngésző tiltja a localStorage-ot, a lista csak az adott oldalon él.
  }
}

export function watchCount(watchlist: Watchlist): number {
  return Object.keys(watchlist).length;
}

export function priorityLabel(priority: Priority): string {
  if (priority >= 3) return 'Kiemelt';
  if (priority === 2) return 'Fontos';
  if (priority === 1) return 'Követem';
  return 'Nincs';
}

/**
 * Kompakt URL-paraméter a saját lista megosztásához: `id:prio,id2:prio`
 * (az 1-es prioritás elhagyható a rövidebb URL kedvéért).
 */
export function encodeWatchlistParam(watchlist: Watchlist): string {
  return Object.values(watchlist)
    .filter((entry) => entry.priority > 0)
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))
    .map((entry) =>
      entry.priority > 1 ? `${entry.id}:${entry.priority}` : entry.id
    )
    .join(',');
}

export function decodeWatchlistParam(
  raw: string,
  validIds: Set<string>,
  now = new Date()
): Watchlist {
  const result: Watchlist = {};
  const timestamp = now.toISOString();

  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [id, prioRaw] = trimmed.split(':');
    if (!id || !validIds.has(id)) continue;
    const prioNum = prioRaw ? Number(prioRaw) : 1;
    const priority: Priority = isValidPriority(prioNum) ? prioNum : 1;
    result[id] = { id, priority, addedAt: timestamp };
  }

  return result;
}

export function serializeWatchlist(watchlist: Watchlist): string {
  return JSON.stringify(
    {
      version: 1,
      exported_at: new Date().toISOString(),
      items: Object.values(watchlist)
        .filter((entry) => entry.priority > 0)
        .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)),
    },
    null,
    2
  );
}

export function parseWatchlistJson(
  raw: string,
  validIds: Set<string>,
  now = new Date()
): Watchlist | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;

  const timestamp = now.toISOString();
  const entries: unknown[] = Array.isArray(
    (parsed as { items?: unknown }).items
  )
    ? ((parsed as { items: unknown[] }).items)
    : Array.isArray(parsed)
      ? parsed
      : Object.values(parsed as Record<string, unknown>);

  const result: Watchlist = {};
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id : '';
    if (!id || !validIds.has(id)) continue;
    const priority: Priority = isValidPriority(rec.priority) ? rec.priority : 1;
    const addedAt =
      typeof rec.addedAt === 'string' && rec.addedAt.length > 0
        ? rec.addedAt
        : timestamp;
    result[id] = { id, priority, addedAt };
  }

  return result;
}

export function mergeWatchlists(
  current: Watchlist,
  incoming: Watchlist
): { merged: Watchlist; added: number; updated: number } {
  const merged: Watchlist = { ...current };
  let added = 0;
  let updated = 0;

  for (const [id, entry] of Object.entries(incoming)) {
    const existing = merged[id];
    if (!existing) {
      merged[id] = entry;
      added += 1;
    } else if (entry.priority > existing.priority) {
      merged[id] = { ...existing, priority: entry.priority };
      updated += 1;
    }
  }

  return { merged, added, updated };
}
