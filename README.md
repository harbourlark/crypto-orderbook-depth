# crypto-orderbook-depth

[![npm version](https://img.shields.io/npm/v/crypto-orderbook-depth.svg)](https://www.npmjs.com/package/crypto-orderbook-depth)

Zero-config TypeScript CLI and library to measure live L2 order book depth, top-of-book spreads, order book imbalance, and simulated USD notional execution slippage across Hyperliquid and 9 major crypto exchanges.

Every request reads public market depth endpoints directly through typed exchange SDKs from [Siebly](https://siebly.io) ([siebly.com](https://siebly.com), [docs.siebly.com](https://docs.siebly.com/)). No API keys or wallet private keys are required for public depth checks.

## Supported exchanges (all 10 active Siebly SDKs)

| Exchange | Market format | SDK package | Documentation |
| --- | --- | --- | --- |
| Hyperliquid | `BTC-PERP` | [`@siebly/hyperliquid-api`](https://github.com/sieblyio/hyperliquid-api) | [docs.siebly.com/hyperliquid/](https://docs.siebly.com/hyperliquid/) |
| Binance | `BTCUSDT` | [`binance`](https://github.com/sieblyio/binance) | [docs.siebly.com/binance/](https://docs.siebly.com/binance/) |
| Bybit | `BTCUSDT` | [`bybit-api`](https://github.com/sieblyio/bybit-api) | [docs.siebly.com/bybit/](https://docs.siebly.com/bybit/) |
| OKX | `BTC-USDT` | [`okx-api`](https://github.com/sieblyio/okx-api) | [docs.siebly.com/okx/](https://docs.siebly.com/okx/) |
| Bitget | `BTCUSDT` | [`bitget-api`](https://github.com/sieblyio/bitget-api) | [docs.siebly.com/bitget/](https://docs.siebly.com/bitget/) |
| KuCoin | `BTC-USDT` | [`kucoin-api`](https://github.com/sieblyio/kucoin-api) | [docs.siebly.com/kucoin/](https://docs.siebly.com/kucoin/) |
| Gate | `BTC_USDT` | [`gateio-api`](https://github.com/sieblyio/gateio-api) | [docs.siebly.com/gate/](https://docs.siebly.com/gate/) |
| Coinbase | `BTC-USD` | [`coinbase-api`](https://github.com/sieblyio/coinbase-api) | [docs.siebly.com/coinbase/](https://docs.siebly.com/coinbase/) |
| Kraken | `XXBTZUSD` | [`@siebly/kraken-api`](https://github.com/sieblyio/kraken-api) | [docs.siebly.com/kraken/](https://docs.siebly.com/kraken/) |
| HTX | `BTCUSDT` | [`@siebly/htx-api`](https://github.com/sieblyio/htx-api) | [docs.siebly.com/htx/](https://docs.siebly.com/htx/) |

## Install

Run straight away with `npx`:

```bash
npx crypto-orderbook-depth --symbol BTC --notional 100000 --summary
```

Install globally for the `crypto-depth` command:

```bash
npm install -g crypto-orderbook-depth
crypto-depth --symbol ETH --notional 50000 --exchanges hyperliquid,binance,okx,kraken --summary
```

Or add it as a library in your own TypeScript project:

```bash
npm install crypto-orderbook-depth
```

## CLI options

```text
--symbol <ASSET>       Base asset to inspect (default: BTC)
--notional <USD>       Order size in USD to simulate on bid & ask books (default: 100000)
--exchanges <LIST>     Comma-separated exchanges or "all" (default: all)
--depth <N>            Order book levels requested per exchange (default: 100, max: 500)
--timeout <MS>         Per-exchange request timeout in ms (default: 8000, max: 60000)
--summary              Include consolidated cross-exchange liquidity summary
--json                 Emit machine-readable JSON
-v, --version          Print CLI version
-h, --help             Show help
```

## Library usage

```ts
import { fetchAllDepthReports } from 'crypto-orderbook-depth';
import {
  rankVenuesByExecutionCost,
  summariseCrossExchangeLiquidity,
} from 'crypto-orderbook-depth/analytics';

const controller = new AbortController();

const reports = await fetchAllDepthReports({
  symbol: 'BTC',
  notionalUsd: 250_000,
  exchanges: ['hyperliquid', 'okx', 'kraken'],
  depth: 100,
  timeoutMs: 8_000,
  signal: controller.signal,
});

const summary = summariseCrossExchangeLiquidity(reports);
const ranked = rankVenuesByExecutionCost(reports, 'roundtrip');
console.log(summary.medianMidPrice, summary.consolidatedSpreadBps, ranked[0]);
```

## Pure analytics subpath (`crypto-orderbook-depth/analytics`)

Import deterministic, zero-network analytics helpers without pulling in live exchange calls:

- `computeOrderBookImbalance(book, levels)`: top-of-book USD notional imbalance in `[-1, 1]` with `bid-heavy`, `ask-heavy`, or `balanced` classification.
- `rankVenuesByExecutionCost(reports, side)`: ranks healthy venues by simulated `buy`, `sell`, or `roundtrip` slippage, placing full fills ahead of partial fills.
- `summariseCrossExchangeLiquidity(reports)`: computes consolidated BBO, crossed-book detection, median mid-price, mid-price dispersion in bps, aggregate +/-10 bps and +/-50 bps depth, and best execution venues.
- `buildSlippageCurve(book, notionalsUsd)`: evaluates buy and sell execution slippage across a ladder of USD notional sizes.

## Development, tests & live smoke check

```bash
npm install
npm run typecheck
npm run build
npm test
npm run smoke
```

## Security note

Public L2 order book queries need no credentials. If you extend this tool with authenticated exchange endpoints, configure strict IP whitelists on your API keys and grant only the minimum permissions required for your workflow. See [SECURITY.md](./SECURITY.md) for reporting guidelines.

## License

MIT
