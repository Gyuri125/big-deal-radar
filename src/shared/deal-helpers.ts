import type { Deal, DealCategory, DealSource, DealType } from '../types';
import {
  addDays,
  formatHuf,
  parseISODate,
  type EffectiveDate,
} from '../utils/dates';
import type { IcsEvent } from '../utils/ics';

export const TYPE_LABELS: Record<DealType, string> = {
  flat: '★ Prémium ugyanannyi',
  free: 'Ingyenes',
  sale: 'Akció',
  money: 'Pénzügy',
  access: 'Különleges hozzáférés',
};

export const CATEGORY_LABELS: Record<DealCategory, string> = {
  mozi: 'Mozi',
  kultura: 'Kultúra',
  muzeum: 'Múzeum',
  gasztro: 'Gasztronómia',
  utazas: 'Utazás',
  vasarlas: 'Vásárlás',
  penzugy: 'Pénzügy',
  egeszseg: 'Egészség',
  csalad: 'Család',
  egyeb: 'Egyéb',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return map[char] ?? char;
  });
}

export function safeExternalHref(value: string | null | undefined): string {
  if (!value) return '#';
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? value : '#';
  } catch {
    return '#';
  }
}

export function dealTypeLabel(type: DealType): string {
  return TYPE_LABELS[type];
}

export function sourceTypeLabel(type: DealSource['type']): string {
  if (type === 'official') return 'Hivatalos';
  if (type === 'ticket') return 'Jegy';
  if (type === 'article') return 'Cikk';
  return 'Keresés';
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function priceLabel(deal: Deal): string {
  if (deal.type === 'free' || deal.deal_price === 0) return 'Ingyenes';
  if (deal.deal_price !== null) return formatHuf(deal.deal_price);
  return 'Ár a forrásban';
}

export function bookingNoteLabel(deal: Deal): string {
  return deal.type === 'free' ? 'Tudnivaló' : 'Jegyvásárlás';
}

export function googleMapsRouteUrl(deal: Deal): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${deal.location}, Hungary`
  )}`;
}

export function googleCalendarUrl(
  deal: Deal,
  effective: EffectiveDate | null
): string | null {
  if (!effective) return null;

  const start = effective.start;
  const end = effective.end ?? start;
  const format = (date: Date): string =>
    `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(
      date.getDate()
    ).padStart(2, '0')}`;
  const details = [
    deal.deal,
    deal.booking_note ? `${bookingNoteLabel(deal)}: ${deal.booking_note}` : '',
    deal.sources[0]?.url ? `Forrás: ${deal.sources[0].url}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: deal.title,
    dates: `${format(start)}/${format(addDays(end, 1))}`,
    details,
    location: deal.location,
  }).toString()}`;
}

export function calendarEventsForDeal(
  deal: Deal,
  effective: EffectiveDate | null
): IcsEvent[] {
  if (!effective) return [];

  const events: IcsEvent[] = [
    {
      uid: `${deal.id}@big-deal-radar`,
      start: effective.start,
      end: effective.end ?? effective.start,
      summary: deal.title,
      description: `${deal.deal}${
        deal.booking_note
          ? `\n\n${bookingNoteLabel(deal)}: ${deal.booking_note}`
          : ''
      }`,
      location: deal.location,
      url: deal.source_url,
    },
  ];

  if (deal.booking_opens) {
    const bookingDate = parseISODate(deal.booking_opens);
    events.push({
      uid: `${deal.id}-booking@big-deal-radar`,
      start: bookingDate,
      end: bookingDate,
      summary: `Foglalás nyílik: ${deal.title}`,
      description: deal.booking_note ?? deal.deal,
    });
  }

  return events;
}
