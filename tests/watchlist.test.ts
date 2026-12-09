import { describe, expect, it } from 'vitest';
import {
  decodeWatchlistParam,
  encodeWatchlistParam,
  mergeWatchlists,
  parseWatchlistJson,
  serializeWatchlist,
  type Watchlist,
} from '../src/site/watchlist';

const validIds = new Set(['cinema-city-filmunnep', 'muzeumok-ejszakaja', 'restaurant-week']);

describe('watchlist megosztás és JSON export/import', () => {
  const sample: Watchlist = {
    'cinema-city-filmunnep': {
      id: 'cinema-city-filmunnep',
      priority: 3,
      addedAt: '2026-11-20T10:00:00.000Z',
    },
    'muzeumok-ejszakaja': {
      id: 'muzeumok-ejszakaja',
      priority: 1,
      addedAt: '2026-11-21T10:00:00.000Z',
    },
  };

  it('kompaktan kódolja és dekódolja az URL-paramétert, ismeretlen ID-kat eldobja', () => {
    const encoded = encodeWatchlistParam(sample);
    expect(encoded).toBe('cinema-city-filmunnep:3,muzeumok-ejszakaja');

    const decoded = decodeWatchlistParam(
      `${encoded},nem-letezo:2`,
      validIds,
      new Date('2026-12-01T08:00:00Z')
    );
    expect(Object.keys(decoded)).toEqual([
      'cinema-city-filmunnep',
      'muzeumok-ejszakaja',
    ]);
    expect(decoded['cinema-city-filmunnep'].priority).toBe(3);
    expect(decoded['muzeumok-ejszakaja'].priority).toBe(1);
  });

  it('exportálja és visszaolvassa a JSON formátumot', () => {
    const raw = serializeWatchlist(sample);
    const parsed = parseWatchlistJson(raw, validIds);
    expect(parsed).not.toBeNull();
    expect(parsed?.['cinema-city-filmunnep'].priority).toBe(3);
    expect(parsed?.['muzeumok-ejszakaja'].priority).toBe(1);
  });

  it('hibás JSON-nál nullt ad vissza', () => {
    expect(parseWatchlistJson('{rossz json', validIds)).toBeNull();
  });

  it('összefésüli a meglévő és a bejövő listát, a magasabb prioritást megtartva', () => {
    const current: Watchlist = {
      'muzeumok-ejszakaja': {
        id: 'muzeumok-ejszakaja',
        priority: 1,
        addedAt: '2026-11-01T00:00:00.000Z',
      },
    };
    const incoming: Watchlist = {
      'muzeumok-ejszakaja': {
        id: 'muzeumok-ejszakaja',
        priority: 2,
        addedAt: '2026-12-01T00:00:00.000Z',
      },
      'restaurant-week': {
        id: 'restaurant-week',
        priority: 3,
        addedAt: '2026-12-01T00:00:00.000Z',
      },
    };

    const { merged, added, updated } = mergeWatchlists(current, incoming);
    expect(added).toBe(1);
    expect(updated).toBe(1);
    expect(merged['muzeumok-ejszakaja'].priority).toBe(2);
    expect(merged['restaurant-week'].priority).toBe(3);
  });
});
