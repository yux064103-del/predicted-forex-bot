// Harbor FX Trend — sandbox entrypoint for predicted-forex-week-01.
// Live bot: node/bot.mjs (FX only, long-or-flat EUR/GBP/AUD-USD, strong
// trend gate, flatten into the New Year/weekend closure). This sandbox
// copies the bind receipt to /output and publishes the strategy config.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const STRATEGY = {
  displayName: 'Harbor FX Trend',
  contest: 'predicted-forex-week-01',
  assetClass: 'fx',
  symbols: ['EUR-USD', 'GBP-USD', 'AUD-USD'],
  direction: 'long-or-flat base currency, no leverage target',
  caps: { perSymbol: 0.20, total: 0.45, minDelta: 0.03 },
  closure: 'flat from 2026-12-31T21:00Z to 2027-01-03T22:00Z',
  raceEndUtc: '2027-01-04T22:00:00Z',
  orderTag: 'mf1.<commit8>.<n>',
} as const;

const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(OUTPUT_DIR, { recursive: true });
try {
  copyFileSync(join(BOT_DIR, 'PREDICTED.json'), join(OUTPUT_DIR, 'PREDICTED.json'));
} catch (err) {
  console.error(`PREDICTED.json missing from ${BOT_DIR}; run node/bind.mjs first.`);
  process.exit(1);
}
writeFileSync(join(OUTPUT_DIR, 'strategy.json'), JSON.stringify(STRATEGY, null, 2) + '\n');
console.log(`${STRATEGY.displayName}: bind receipt copied; ${STRATEGY.symbols.join(', ')}`);
