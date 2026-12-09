import { describe, expect, it } from 'vitest';
import {
  calendarEventsForDeal,
  domainOf,
  escapeHtml,
  googleCalendarUrl,
  googleMapsRouteUrl,
  priceLabel,
  safeExternalHref,
} from '../src/shared/deal-helpers';
import type { Deal } from '../src/types';

const sampleDeal: Deal = {
  id: 'cinema-city-filmunnep',
  title: 'Cinema City Filmünnep',
  category: 'mozi',
  type: 'flat',
  timing: 'Október eleje',
  date_start: '2026-10-08',
  date_end: '2026-10-11',
  booking_opens: '2026-10-01',
  month: 10,
  months: [10],
  recurrence: 'annual',
  deal: 'Minden jegy egységes áron, IMAX/4DX is.',
  normal_price: 3900,
  deal_price: 1690,
  price_note: null,
  currency: 'HUF',
  location: 'Budapest',
  source_url: 'https://www.cinemacity.hu/filmunnep',
  booking_url: 'https://www.cinemacity.hu/',
  booking_note: 'A legjobb időpontok gyorsan elfogynak.',
  sources: [
    {
      label: 'Cinema City',
      url: 'https://www.cinemacity.hu/filmunnep',
      type: 'official',
    },
  ],
  confidence: 'verified',
  last_checked: '2026-11-22',
  tags: ['mozi', 'program'],
  notes: null,
  featured: true,
};

describe('shared deal-helpers', () => {
  it('escape-eli a veszélyes HTML karaktereket és szűri a nem http(s) linkeket', () => {
    expect(escapeHtml('<a href="x">A & B</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;A &amp; B&lt;/a&gt;'
    );
    expect(safeExternalHref('https://example.com/a')).toBe('https://example.com/a');
    expect(safeExternalHref('javascript:alert(1)')).toBe('#');
    expect(safeExternalHref(null)).toBe('#');
  });

  it('formázza a domaint, az árat és az útvonal/naptár linkeket', () => {
    expect(domainOf('https://www.cinemacity.hu/filmunnep')).toBe('cinemacity.hu');
    expect(priceLabel(sampleDeal)).toContain('1');
    expect(priceLabel(sampleDeal)).toContain('Ft');
    expect(googleMapsRouteUrl(sampleDeal)).toContain('Budapest%2C%20Hungary');

    const gcal = googleCalendarUrl(sampleDeal, {
      start: new Date(2026, 9, 8),
      end: new Date(2026, 9, 11),
      estimated: false,
    });
    expect(gcal).toContain('dates=20261008%2F20261012');
    expect(gcal).toContain('Cinema+City+Film');
  });

  it('eseményt és foglalásnyílás-eseményt is készít ICS-hez', () => {
    const events = calendarEventsForDeal(sampleDeal, {
      start: new Date(2026, 9, 8),
      end: new Date(2026, 9, 11),
      estimated: false,
    });
    expect(events).toHaveLength(2);
    expect(events[0].uid).toBe('cinema-city-filmunnep@big-deal-radar');
    expect(events[1].uid).toBe('cinema-city-filmunnep-booking@big-deal-radar');
  });
});
