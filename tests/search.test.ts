import { describe, expect, it } from 'vitest';
import {
  highlightMatch,
  interpretQuery,
  matchesSearchText,
  normalizeSearch,
  type SearchableDeal,
} from '../src/site/search';

const sampleDeal: SearchableDeal = {
  id: 'muzeumok-ejszakaja',
  title: 'Múzeumok Éjszakája & Tárlatok',
  category: 'muzeum',
  type: 'flat',
  timing: 'Június 20.',
  date_start: '2026-06-20',
  date_end: '2026-06-20',
  booking_opens: null,
  month: 6,
  months: [6],
  recurrence: 'annual',
  deal: 'Egy karszalaggal 100+ budapesti múzeum és kiállítás látogatható.',
  normal_price: 12000,
  deal_price: 3000,
  price_note: null,
  currency: 'HUF',
  location: 'Budapest',
  source_url: 'https://muzej.hu/',
  booking_url: null,
  booking_note: null,
  sources: [{ label: 'Hivatalos', url: 'https://muzej.hu/', type: 'official' }],
  confidence: 'verified',
  last_checked: '2026-11-22',
  tags: ['program', 'muzeum'],
  notes: null,
  featured: true,
  effective: null,
  dateLabel: '2026. június 20.',
};

describe('normalizeSearch', () => {
  it('eltávolítja az ékezeteket és kisbetűsít', () => {
    expect(normalizeSearch('Múzeumok Éjszakája – 2027!')).toBe(
      'muzeumok ejszakaja 2027'
    );
  });
});

describe('highlightMatch', () => {
  it('ékezetfüggetlenül emeli ki a találatokat az eredeti ékezetek megtartásával', () => {
    expect(highlightMatch('Múzeumok Éjszakája', 'muzeum ejszaka')).toBe(
      '<mark>Múzeum</mark>ok <mark>Éjszaká</mark>ja'
    );
  });

  it('nem rontja el a HTML-entitásokat (amp, lt, gt, quot)', () => {
    expect(highlightMatch('Mozi & színház "est"', 'amp quot')).toBe(
      'Mozi &amp; színház &quot;est&quot;'
    );
  });

  it('biztonságosan escape-eli a HTML-tageket XSS ellen', () => {
    const out = highlightMatch('<script>alert("teszt")</script>', 'teszt');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
    expect(out).toContain('<mark>teszt</mark>');
  });

  it('összevonja az átfedő találati tartományokat', () => {
    expect(highlightMatch('Borfesztivál', 'bor borfeszt')).toBe(
      '<mark>Borfeszt</mark>ivál'
    );
  });
});

describe('interpretQuery', () => {
  it('értelmezi a természetes nyelvű magyar kereséseket', () => {
    const intent = interpretQuery('ingyenes mozi hétvégén 2027');
    expect(intent.budget).toBe('free');
    expect(intent.categories).toEqual(['mozi']);
    expect(intent.time).toBe('weekend');
    expect(intent.year).toBe(2027);
    expect(intent.text).toBe('');
    expect(intent.labels).toEqual(['Ingyenes', 'Mozi', 'Hétvége', '2027']);
  });

  it('értelmezi az árkorlátot és a maradék keresőszót', () => {
    const intent = interpretQuery('randi 10 ezer alatt színház');
    expect(intent.maxPrice).toBe(10000);
    expect(intent.budget).toBe('under10');
    expect(intent.text).toBe('randi szinhaz');
    expect(intent.labels).toContain('Színház');
    expect(intent.labels).toContain('Randi');
  });
});

describe('matchesSearchText', () => {
  it('ékezet nélkül és szinonimával is talál', () => {
    expect(matchesSearchText(sampleDeal, 'muzeum budapest')).toBe(true);
    expect(matchesSearchText(sampleDeal, 'program kiallitas')).toBe(true);
    expect(matchesSearchText(sampleDeal, 'repulojegy')).toBe(false);
  });
});
