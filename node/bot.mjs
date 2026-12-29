// Harbor FX Trend — live paper bot for predicted-forex-week-01.
// FX only (EUR-USD, GBP-USD, AUD-USD; asset_class fx), long-or-flat in the
// base currency. FX daily vol is ~0.3-0.6%, so MPPM(gamma=10) variance
// penalty is tiny at 20%/pair, 45% total notional; the enemy is spread /
// churn, hence a strong-trend gate, 15-min checks and a 3% min delta.
// Closed New Year's Day + weekend (Thu Dec 31 17:00 NY to Sun Jan 3 17:00
// NY): the bot idles then and flattens into the closure to dodge gap risk.
// Prices: Kraken public hourly OHLC (predicted.gg serves no quotes).
// Env: CT_API_KEY, RACE_COMMIT8 (required, never commit), STATE_FILE
// (per-contest!), DRY_RUN=1, ONCE=1, POLL_INTERVAL_SEC.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const RACE_END = Date.parse('2027-01-04T22:00:00Z');
const CLOSED_FROM = Date.parse('2026-12-31T22:00:00Z'); // Dec 31 17:00 NY
const CLOSED_TO = Date.parse('2027-01-03T22:00:00Z');   // Jan 3 17:00 NY
const MARKETS = [
  { symbol: 'EUR-USD', kraken: 'EUR/USD' },
  { symbol: 'GBP-USD', kraken: 'GBP/USD' },
  { symbol: 'AUD-USD', kraken: 'AUD/USD' },
];
const MAX_SYM = 0.20, MAX_TOTAL = 0.45, MIN_DELTA = 0.03;

function need(n) { const v = process.env[n]?.trim(); if (!v) throw new Error(`Missing ${n}`); return v; }
async function getJson(url, init = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status} ${new URL(url).host}: ${t.slice(0, 200)}`);
  return JSON.parse(t);
}
const ema = (xs, p) => { const k = 2 / (p + 1); let e = xs[0]; for (const x of xs) e = x * k + e * (1 - k); return e; };

export function targetFrac(closes) {
  const price = closes.at(-1);
  const trend = ema(closes.slice(-96), 6) / ema(closes.slice(-240), 48) - 1;
  const mom48 = price / closes.at(-49) - 1;
  // FX trends are small: require a clear 6h-over-48h EMA gap, no crash.
  if (trend <= 0.0008 || mom48 <= -0.004) return 0;
  return trend > 0.0025 ? MAX_SYM : MAX_SYM * 0.6;
}

function loadState(p) {
  try { return JSON.parse(readFileSync(p, 'utf8')); }
  catch { return { seq: Math.floor(Date.now() / 1000), peak: 0, fills: 0, flatUntil: 0 }; }
}

async function step(cfg) {
  const now = Date.now();
  const api = (path, init = {}) => getJson(cfg.base + path, {
    ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
  });
  const [acct, pos] = await Promise.all([api('/v1/account'), api('/v1/positions')]);
  const equity = Number(acct.equity ?? 0);
  if (!(equity > 0)) throw new Error('equity unavailable');
  const s = cfg.state;
  s.peak = Math.max(s.peak, equity);
  const dd = 1 - equity / s.peak;
  if (dd >= 0.02) s.flatUntil = now + 24 * 3600e3; // FX: 2% dd is already large
  const inClosure = now >= CLOSED_FROM && now < CLOSED_TO;
  const flattenSoon = now >= CLOSED_FROM - 3600e3 && now < CLOSED_FROM;
  const scale = (inClosure || flattenSoon || now < s.flatUntil) ? 0 : dd >= 0.01 ? 0.5 : 1;
  const held = new Map((pos.items ?? []).map((p) => [String(p.symbol), Number(p.qty ?? 0)]));
  const needFills = s.fills < 10 && (RACE_END - now) < 2.0 * 86400e3 && !inClosure;
  let used = 0;
  for (const mkt of MARKETS) {
    let closes;
    try {
      const doc = await getJson(`https://api.kraken.com/0/public/OHLC?assetVersion=1&pair=${mkt.kraken}&interval=60`);
      closes = (doc?.result?.[mkt.kraken] ?? []).map((r) => Number(r[4]));
      if (closes.length < 60) throw new Error('short OHLC');
    } catch (e) { console.error(mkt.symbol, e.message); continue; }
    const price = closes.at(-1);
    let frac = Math.min(targetFrac(closes) * scale, Math.max(0, MAX_TOTAL - used));
    used += frac;
    const current = (held.get(mkt.symbol) ?? 0) * price;
    let delta = equity * frac - current;
    if (Math.abs(delta) < equity * MIN_DELTA) {
      if (!needFills) continue;
      delta = current > equity * 0.05 ? -equity * 0.031 : equity * 0.031;
    }
    delta = Math.max(-equity * MAX_SYM, Math.min(equity * MAX_SYM, delta));
    if (delta < 0 && (held.get(mkt.symbol) ?? 0) <= 0) continue;
    if (inClosure) continue; // market shut; orders would only be refused
    s.seq += 1;
    const order = {
      client_order_id: `mf1.${cfg.commit8}.${s.seq}`, symbol: mkt.symbol,
      asset_class: 'fx', side: delta > 0 ? 'buy' : 'sell', type: 'market',
      time_in_force: 'gtc',
      ...(delta > 0 ? { notional: delta.toFixed(2) }
                    : { qty: (Math.abs(delta) / price).toFixed(2) }),
    };
    if (cfg.dry) { console.log('[dry]', JSON.stringify(order)); continue; }
    try {
      const a = await api('/v1/orders', { method: 'POST', body: JSON.stringify(order) });
      s.fills += 1;
      console.log(new Date().toISOString(), order.side, mkt.symbol, a.order?.status ?? 'accepted', 'fills', s.fills);
    } catch (e) { console.error(mkt.symbol, 'refused:', e.message); }
  }
  mkdirSync(dirname(cfg.stateFile), { recursive: true });
  writeFileSync(cfg.stateFile, JSON.stringify(s, null, 2));
  console.log(new Date().toISOString(), 'equity', equity.toFixed(2), 'dd', (dd * 100).toFixed(3) + '%', 'fills', s.fills);
}

async function main() {
  const commit8 = need('RACE_COMMIT8').toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(commit8)) throw new Error('RACE_COMMIT8 must be 8 hex');
  const stateFile = process.env.STATE_FILE?.trim()
    || resolve(process.env.HOME ?? '.', '.makefun-predicted-forex/state.json');
  const cfg = {
    base: (process.env.PREDICTED_API_URL?.trim() || 'https://api.predicted.gg').replace(/\/+$/, ''),
    key: need('CT_API_KEY'), commit8, dry: process.env.DRY_RUN === '1',
    stateFile, state: loadState(stateFile),
  };
  while (Date.now() < RACE_END) {
    try { await step(cfg); } catch (e) { console.error('cycle:', e.message); }
    if (process.env.ONCE === '1') break;
    await new Promise((r) => setTimeout(r, Math.max(60, Number(process.env.POLL_INTERVAL_SEC) || 900) * 1000));
  }
  console.log('race window ended; bot stopping');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
