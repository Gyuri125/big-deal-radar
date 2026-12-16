import { loadDeals } from '../src/pipeline/load';
import { diffDays, nextOccurrence, parseISODate } from '../src/utils/dates';
import { createLogger } from '../src/utils/logger';

const log = createLogger('audit');

function main(): void {
  const { deals } = loadDeals();
  const now = new Date();
  const currentYear = now.getFullYear();

  const expiredOneOff = deals.filter(
    (deal) =>
      deal.recurrence === 'oneoff' &&
      deal.date_start !== null &&
      nextOccurrence(deal, now) === null
  );

  const outdatedAnnual = deals.filter((deal) => {
    if (deal.recurrence !== 'annual' || !deal.date_start) return false;
    const effective = nextOccurrence(deal, now);
    return Boolean(effective?.estimated);
  });

  const staleChecked = deals.filter((deal) => {
    if (!deal.last_checked) return true;
    return diffDays(parseISODate(deal.last_checked), now) > 90;
  });

  const missingNormalPrice = deals.filter(
    (deal) =>
      deal.type !== 'free' &&
      deal.type !== 'money' &&
      deal.deal_price !== null &&
      deal.deal_price > 0 &&
      deal.normal_price === null
  );

  const missingBookingOpens = deals.filter(
    (deal) => deal.booking_url !== null && deal.booking_opens === null
  );

  const needsCheck = deals.filter((deal) => deal.confidence !== 'verified');

  console.log('\n📋 Big-deal radar – adategészség és frissességi audit\n');
  console.log(`Összes deal: ${deals.length} (aktuális év: ${currentYear})`);
  console.log(`- Lejárt egyszeri (oneoff) deal: ${expiredOneOff.length}`);
  console.log(
    `- Becsült évre átforduló éves (annual) deal: ${outdatedAnnual.length}`
  );
  console.log(`- 90 napnál régebben ellenőrzött deal: ${staleChecked.length}`);
  console.log(`- Nem verified státuszú deal: ${needsCheck.length}`);
  console.log(
    `- Hiányzó normál ár (van deal_price, nincs normal_price): ${missingNormalPrice.length}`
  );
  console.log(
    `- Hiányzó foglalásnyílás (van booking_url, nincs booking_opens): ${missingBookingOpens.length}`
  );

  if (expiredOneOff.length > 0) {
    console.log('\n⏳ Lejárt egyszeri dealek:');
    for (const deal of expiredOneOff) {
      console.log(`  - ${deal.id} (${deal.title}) – ${deal.date_start}`);
    }
  }

  if (outdatedAnnual.length > 0) {
    console.log(
      `\n📅 Következő évre becsléssel átforduló éves dealek (első 15 / ${outdatedAnnual.length}):`
    );
    for (const deal of outdatedAnnual.slice(0, 15)) {
      console.log(
        `  - ${deal.id} (${deal.title}) – forrás dátum: ${deal.date_start}`
      );
    }
  }

  if (missingNormalPrice.length > 0) {
    console.log(
      `\n💸 Hiányzó normál ár a megtakarítás-számításhoz (${missingNormalPrice.length} deal, első 10):`
    );
    for (const deal of missingNormalPrice.slice(0, 10)) {
      console.log(
        `  - ${deal.id} (${deal.title}) – deal_price: ${deal.deal_price} Ft`
      );
    }
  }

  if (missingBookingOpens.length > 0) {
    console.log(
      `\n🎟️ Van booking_url, de nincs booking_opens (${missingBookingOpens.length} deal, első 10):`
    );
    for (const deal of missingBookingOpens.slice(0, 10)) {
      console.log(`  - ${deal.id} (${deal.title})`);
    }
  }

  log.info(
    `Adategészség audit: ${deals.length} deal · lejárt oneoff: ${expiredOneOff.length} · becsült éves: ${outdatedAnnual.length} · hiányzó normál ár: ${missingNormalPrice.length} · hiányzó booking_opens: ${missingBookingOpens.length}`
  );
  console.log('');
}

main();
