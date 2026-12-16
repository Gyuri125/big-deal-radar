import fs from 'node:fs';
import path from 'node:path';

interface MonitorItem {
  label: string;
  url: string;
  similarity?: number;
  new_years?: string[];
  new_keywords?: string[];
}

interface MonitorReport {
  checked_at: string;
  changed: MonitorItem[];
  added: MonitorItem[];
  blocked?: Array<MonitorItem & { status: number }>;
  errors: Array<MonitorItem & { error: string }>;
}

const root = process.cwd();
const reportPath = path.join(root, 'data', 'source-monitor-report.json');

if (!fs.existsSync(reportPath)) {
  console.log('Nincs source-monitor-report.json – nincs issue.');
  fs.writeFileSync(path.join(root, 'source-monitor-count.txt'), '0', 'utf8');
  process.exit(0);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as MonitorReport;
const items = report.changed.length + report.errors.length;

fs.writeFileSync(
  path.join(root, 'source-monitor-count.txt'),
  String(items),
  'utf8'
);

if (items === 0) {
  console.log('Nincs változás vagy hiba – nincs issue.');
  process.exit(0);
}

const lines = [
  `Automatikus forrásfigyelés: **${new Date(report.checked_at).toLocaleString('hu-HU')}**`,
  '',
];

if (report.changed.length > 0) {
  lines.push('## Változott források', '');
  for (const item of report.changed) {
    const details: string[] = [];
    if (typeof item.similarity === 'number') {
      details.push(`hasonlóság: ${Math.round(item.similarity * 100)}%`);
    }
    if (item.new_years && item.new_years.length > 0) {
      details.push(`új évszámok: **${item.new_years.join(', ')}**`);
    }
    const suffix = details.length > 0 ? ` (${details.join(' · ')})` : '';
    lines.push(`- **${item.label}** – ${item.url}${suffix}`);
    if (item.new_keywords && item.new_keywords.length > 0) {
      lines.push(`  - Új szavak minta: \`${item.new_keywords.join('`, `')}\``);
    }
  }
  lines.push('');
}

if (report.errors.length > 0) {
  lines.push('## Hibák', '');
  for (const item of report.errors) {
    lines.push(`- **${item.label}** – ${item.url} – ${item.error}`);
  }
  lines.push('');
}

if (report.blocked && report.blocked.length > 0) {
  lines.push('## Botblokkolt források (tájékoztató)', '');
  for (const item of report.blocked) {
    lines.push(`- **${item.label}** – ${item.url} (HTTP ${item.status})`);
  }
  lines.push('');
}

lines.push(
  'Ellenőrizd, hogy a változás érinti-e a radar adatait. Ha igen, frissítsd a deal adatait vagy a forrását.',
  '',
  `Érintett fájlok: \`data/source-monitor.json\`, \`data/source-hashes.json\`, \`data/source-monitor-report.json\`.`
);

fs.writeFileSync(
  path.join(root, 'source-monitor-issue.md'),
  `${lines.join('\n')}\n`,
  'utf8'
);
console.log(`Issue body elkészült (${items} elem).`);
