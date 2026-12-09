export type LinkStatusKind = 'ok' | 'blocked' | 'failed' | 'unreachable';

/**
 * Ezek a státuszkódok jellemzően botblokkot jelentenek, nem halott linket.
 * A böngészőből ugyanaz az oldal általában elérhető.
 */
export const BLOCKED_LINK_STATUSES = new Set<number>([
  401, 403, 429, 511, 520, 521, 522, 523, 524,
]);

/**
 * Átmeneti gateway / karbantartási / túlterhelési HTTP státuszkódok.
 * A linkellenőrző újrapróbálja ezeket, és tartós fennálláskor `unreachable`
 * kategóriába sorolja őket, hogy ne okozzanak fals CI-riasztást.
 */
export const TRANSIENT_HTTP_STATUSES = new Set<number>([502, 503, 504]);

/**
 * Tartós DNS-hibák: a domain nem oldható fel (valószínűleg megszűnt vagy elírt).
 */
const PERMANENT_NETWORK_ERROR_RE = /\b(ENOTFOUND|EAI_NONAME|ERR_NAME_NOT_RESOLVED)\b/i;

export function classifyLinkStatus(
  status: number | string,
  error?: string | null
): LinkStatusKind {
  if (status === 'ERR' || typeof status !== 'number') {
    if (error && PERMANENT_NETWORK_ERROR_RE.test(error)) {
      return 'failed';
    }
    return 'unreachable';
  }
  if (BLOCKED_LINK_STATUSES.has(status)) return 'blocked';
  if (TRANSIENT_HTTP_STATUSES.has(status)) return 'unreachable';
  if (status >= 400) return 'failed';
  return 'ok';
}

export interface LinkStatusCounts {
  ok: number;
  blocked: number;
  failed: number;
  unreachable: number;
}

export type LinkStatusInput =
  | number
  | string
  | { status: number | string; error?: string | null };

export function summarizeLinkStatuses(
  statuses: LinkStatusInput[]
): LinkStatusCounts {
  const counts: LinkStatusCounts = {
    ok: 0,
    blocked: 0,
    failed: 0,
    unreachable: 0,
  };

  for (const item of statuses) {
    if (typeof item === 'object' && item !== null) {
      counts[classifyLinkStatus(item.status, item.error)] += 1;
    } else {
      counts[classifyLinkStatus(item)] += 1;
    }
  }

  return counts;
}
