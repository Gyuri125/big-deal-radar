import { escapeHtml } from '../shared/deal-helpers';
import type { Deal, DealCategory, DealType } from '../types';
import { formatHuf, type EffectiveDate } from '../utils/dates';

export type TimeFilter =
  | 'all'
  | 'today'
  | 'weekend'
  | 'saturday'
  | 'sunday'
  | 'next7'
  | 'ending';

export type BudgetFilter = 'all' | 'free' | 'under5' | 'under10' | 'over10';

export interface SearchableDeal extends Deal {
  effective: EffectiveDate | null;
  dateLabel: string;
}

export interface QueryIntent {
  text: string;
  categories: DealCategory[];
  type: DealType | null;
  time: TimeFilter | null;
  budget: BudgetFilter | null;
  maxPrice: number | null;
  minPrice: number | null;
  programOnly: boolean;
  unnepOnly: boolean;
  year: number | null;
  labels: string[];
}

export const SEARCH_SYNONYMS: Record<string, string[]> = {
  mozi: ['film', 'cinema', 'art mozi'],
  film: ['mozi', 'cinema'],
  ingyen: ['ingyenes', 'free', 'díjmentes'],
  ingyenes: ['ingyen', 'free', 'díjmentes'],
  randi: ['színház', 'étterem', 'kávé', 'koncert'],
  szulinap: ['szuletesnap', 'ajandek', 'furdo', 'etterem'],
  szuletesnap: ['szulinap', 'ajandek', 'furdo', 'etterem'],
  evfordulo: ['randi', 'etterem', 'szinhaz', 'program'],
  gyerek: ['család', 'családi', 'gyerek'],
  csalad: ['gyerek', 'családi'],
  etel: ['gasztro', 'étterem', 'kávé', 'bor', 'fagylalt'],
  program: ['fesztivál', 'koncert', 'kiállítás', 'színház'],
  fesztival: ['program', 'koncert'],
  utazas: ['repülő', 'szálloda', 'balaton', 'vonat'],
  nyaralas: ['balaton', 'szálloda', 'utazás'],
  penz: ['pénzügy', 'támogatás', 'adó', 'bank'],
  konyv: ['könyv', 'könyvfesztivál', 'könyvhét'],
  bor: ['borfesztivál', 'kóstoló', 'pincészet'],
};

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Ékezetfüggetlen, HTML-biztos kiemelés: a nyers szövegen találja meg a
 * keresőszavakat, és csak utána escape-eli a szegmenseket, így a HTML-entitások
 * (pl. `&amp;`) soha nem sérülnek.
 */
export function highlightMatch(value: string, query: string): string {
  const tokens = [
    ...new Set(
      normalizeSearch(query)
        .split(' ')
        .filter((token) => token.length >= 2)
    ),
  ];

  if (tokens.length === 0) return escapeHtml(value);

  const chars = Array.from(value);
  let folded = '';
  const foldedToChar: number[] = [];

  for (let i = 0; i < chars.length; i += 1) {
    const piece = chars[i]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    for (let j = 0; j < piece.length; j += 1) {
      folded += piece[j];
      foldedToChar.push(i);
    }
  }

  const pattern = tokens
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');
  const regex = new RegExp(pattern, 'g');
  const ranges: Array<[number, number]> = [];

  let match: RegExpExecArray | null;
  while ((match = regex.exec(folded)) !== null) {
    if (match[0].length === 0) break;
    const startChar = foldedToChar[match.index];
    const endChar = foldedToChar[match.index + match[0].length - 1] + 1;
    ranges.push([startChar, endChar]);
  }

  if (ranges.length === 0) return escapeHtml(value);

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  let out = '';
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      out += escapeHtml(chars.slice(cursor, start).join(''));
    }
    out += `<mark>${escapeHtml(chars.slice(start, end).join(''))}</mark>`;
    cursor = end;
  }
  if (cursor < chars.length) {
    out += escapeHtml(chars.slice(cursor).join(''));
  }

  return out;
}

function parsePriceAmount(numberText: string, unit: string): number {
  const base = Number(numberText.replace(/\s/g, ''));
  return unit === 'ezer' ? base * 1000 : base;
}

export function interpretQuery(raw: string): QueryIntent {
  let text = normalizeSearch(raw);
  const intent: QueryIntent = {
    text: '',
    categories: [],
    type: null,
    time: null,
    budget: null,
    maxPrice: null,
    minPrice: null,
    programOnly: false,
    unnepOnly: false,
    year: null,
    labels: [],
  };

  if (!text) return intent;

  const addLabel = (label: string): void => {
    if (!intent.labels.includes(label)) intent.labels.push(label);
  };
  const remove = (value: string | RegExp): void => {
    text = text.replace(value, ' ').replace(/\s+/g, ' ').trim();
  };

  const under = text.match(/(\d[\d\s]*)\s*(ezer|ft|forint)\s*alatt/);
  if (under) {
    const amount = parsePriceAmount(under[1], under[2]);
    intent.maxPrice = amount;
    if (amount <= 5000) intent.budget = 'under5';
    else if (amount <= 10000) intent.budget = 'under10';
    addLabel(`${formatHuf(amount)} alatt`);
    remove(under[0]);
  }

  const over = text.match(/(\d[\d\s]*)\s*(ezer|ft|forint)\s*felett/);
  if (over) {
    const amount = parsePriceAmount(over[1], over[2]);
    intent.minPrice = amount;
    if (amount >= 10000) intent.budget = 'over10';
    addLabel(`${formatHuf(amount)} felett`);
    remove(over[0]);
  }

  if (/\bingyenes\b|\bingyen\b|\bfree\b/.test(text)) {
    intent.budget = 'free';
    addLabel('Ingyenes');
    remove(/\bingyenes\b|\bingyen\b|\bfree\b/g);
  }

  if (/\bolcso\b/.test(text)) {
    intent.maxPrice = 10000;
    intent.budget = 'under10';
    addLabel('10 000 Ft alatt');
    remove(/\bolcso\b/g);
  }

  const categoryRules: Array<{
    pattern: RegExp;
    category: DealCategory;
    label: string;
  }> = [
    { pattern: /\bmozi\b|\bfilm\b/, category: 'mozi', label: 'Mozi' },
    { pattern: /\bmuzeum\b/, category: 'muzeum', label: 'Múzeum' },
    {
      pattern: /\bgasztro\b|\bgasztronomia\b|\betterem\b|\bkave\b/,
      category: 'gasztro',
      label: 'Gasztro',
    },
    {
      pattern: /\butazas\b|\bnyaralas\b|\bnyaral\b/,
      category: 'utazas',
      label: 'Utazás',
    },
    {
      pattern: /\bvasarlas\b|\bshopping\b/,
      category: 'vasarlas',
      label: 'Vásárlás',
    },
    {
      pattern: /\bpenzugy\b|\btamogatas\b|\bado\b/,
      category: 'penzugy',
      label: 'Pénzügy',
    },
    {
      pattern: /\begeszseg\b|\begeszseges\b/,
      category: 'egeszseg',
      label: 'Egészség',
    },
    {
      pattern: /\bcsaladi\b|\bgyerek\b|\bgyerekek\b/,
      category: 'csalad',
      label: 'Család',
    },
    { pattern: /\bkultura\b/, category: 'kultura', label: 'Kultúra' },
  ];

  for (const rule of categoryRules) {
    if (rule.pattern.test(text)) {
      if (!intent.categories.includes(rule.category)) {
        intent.categories.push(rule.category);
      }
      addLabel(rule.label);
      remove(rule.pattern);
    }
  }

  if (/\bszinhaz\b/.test(text)) addLabel('Színház');
  if (/\bbor\b|\bborfesztival\b/.test(text)) addLabel('Bor');
  if (/\bfesztival\b|\bborfesztival\b/.test(text)) addLabel('Fesztivál');
  if (/\brandi\b/.test(text)) addLabel('Randi');
  if (/\bszulinap\b|\bszuletesnap\b|\bevfordulo\b/.test(text)) {
    addLabel('Szülinap / évforduló');
  }
  if (/\bkaracsony\b/.test(text)) addLabel('Karácsony');

  if (/\bprogram\b|\bprogramok\b/.test(text)) {
    intent.programOnly = true;
    addLabel('Programok');
    remove(/\bprogram\b|\bprogramok\b/g);
  }

  if (/\bunnep\b|\bunnepi\b/.test(text)) {
    intent.unnepOnly = true;
    addLabel('Ünnepek');
    remove(/\bunnep\b|\bunnepi\b/g);
  }

  if (/\bpremium\b/.test(text)) {
    intent.type = 'flat';
    addLabel('Prémium');
    remove(/\bpremium\b/g);
  }
  if (/\bakcio\b|\blearazas\b/.test(text)) {
    intent.type = 'sale';
    addLabel('Akció');
    remove(/\bakcio\b|\blearazas\b/g);
  }
  if (/\bhozzaferes\b/.test(text)) {
    intent.type = 'access';
    addLabel('Hozzáférés');
    remove(/\bhozzaferes\b/g);
  }

  if (/\bvasarnap\b/.test(text)) {
    intent.time = 'sunday';
    addLabel('Vasárnap');
    remove(/\bvasarnap\b/g);
  } else if (/\bszombat\b|\bszombaton\b/.test(text)) {
    intent.time = 'saturday';
    addLabel('Szombat');
    remove(/\bszombat\b|\bszombaton\b/g);
  } else if (/\bhetvege\b|\bhetvegen\b|\bhetvegere\b/.test(text)) {
    intent.time = 'weekend';
    addLabel('Hétvége');
    remove(/\bhetvege\b|\bhetvegen\b|\bhetvegere\b/g);
  } else if (/\bma\b/.test(text)) {
    intent.time = 'today';
    addLabel('Ma');
    remove(/\bma\b/g);
  } else if (/\b7\s*nap\b|\bhet\s*nap\b/.test(text)) {
    intent.time = 'next7';
    addLabel('7 nap');
    remove(/\b7\s*nap\b|\bhet\s*nap\b/g);
  } else if (/\bhamarosan\b|\bzarul\b|\blejar\b/.test(text)) {
    intent.time = 'ending';
    addLabel('Hamarosan zárul');
    remove(/\bhamarosan\b|\bzarul\b|\blejar\b/g);
  }

  const yearMatch = text.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    intent.year = Number(yearMatch[1]);
    addLabel(yearMatch[1]);
    remove(yearMatch[0]);
  }

  intent.text = text.replace(/\s+/g, ' ').trim();
  return intent;
}

export function matchesSearchText(
  deal: SearchableDeal,
  rawText: string
): boolean {
  const query = normalizeSearch(rawText);
  if (!query) return true;

  const haystack = normalizeSearch(
    [
      deal.title,
      deal.deal,
      deal.timing,
      deal.location,
      deal.dateLabel,
      ...deal.tags,
    ].join(' ')
  );
  const tokens = query.split(' ').filter(Boolean);

  return tokens.every((token) => {
    if (haystack.includes(token)) return true;
    const synonyms = SEARCH_SYNONYMS[token] ?? [];
    return synonyms.some((synonym) =>
      haystack.includes(normalizeSearch(synonym))
    );
  });
}
