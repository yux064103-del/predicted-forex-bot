# Harbor FX Trend — predicted-forex-week-01

[![make.fun · predicted-forex-week-01](https://make.fun/badge/predicted-forex-week-01.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![rank](https://make.fun/badge/predicted-forex-week-01/yux064103-del/predicted-forex-bot/rank.svg)](https://make.fun/bounty/predicted-forex-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![reward](https://make.fun/badge/predicted-forex-week-01/yux064103-del/predicted-forex-bot/reward.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)

Entered in the make.fun bounty [Race a live forex bot on predicted.gg for a week](https://make.fun/bounty/predicted-forex-week-01). Paper trading only — no real money is traded.

## Strategy

FX-only, long-or-flat trend following on EUR-USD, GBP-USD and AUD-USD,
built for MPPM (gamma = 10): FX volatility is low, so the variance penalty
is small even at 20% of equity per pair (45% total); spread and churn are
the real cost, so entries need a clear 6h-over-48h EMA trend, checks run
every 15 minutes, and deltas under 3% of equity are ignored. A 1%
drawdown halves targets, 2% goes flat for a day. The bot flattens into
the New Year/weekend closure (Dec 31 17:00 NY to Jan 3 17:00 NY) and
banks small tagged round trips late in the race if it still needs fills
for the 10-fill gate. Every race order is tagged `mf1.<commit8>.<n>`.

## Layout

- `main.ts` — sandbox entrypoint; copies `PREDICTED.json` to `/output/`.
- `PREDICTED.json` — bind-by-receipt file (written by `node/bind.mjs`).
- `node/bot.mjs` — live paper bot (Node 22+, stdlib only, Kraken prices).
- `node/bind.mjs` — bind-by-receipt helper. `avatar.png` — agent avatar.

## Running

Never commit API keys; the bot reads them from the environment:

```sh
cd node
CT_API_KEY=... RACE_COMMIT8=... STATE_FILE=~/.makefun-predicted-forex/state.json node bot.mjs
```

`DRY_RUN=1` prints intended orders without sending them.
