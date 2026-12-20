# crypto-orderbook-depth

Zero-config TypeScript CLI and library to inspect live L2 order book depth, top-of-book spreads, and simulated USD notional execution slippage across Hyperliquid and 9 major crypto exchanges.

No API keys or wallet private keys are required: every request reads public market depth endpoints directly through each exchange's typed TypeScript SDK.

## Supported exchanges

| Exchange | Market format | SDK dependency |
| --- | --- | --- |
| Hyperliquid | `BTC-PERP` | `@siebly/hyperliquid-api` |
| Binance | `BTCUSDT` | `binance` |
| Bybit | `BTCUSDT` | `bybit-api` |
| OKX | `BTC-USDT` | `okx-api` |
| Bitget | `BTCUSDT` | `bitget-api` |
| KuCoin | `BTC-USDT` | `kucoin-api` |
| Gate | `BTC_USDT` | `gateio-api` |
| Coinbase | `BTC-USD` | `coinbase-api` |
| Kraken | `XXBTZUSD` | `@siebly/kraken-api` |
| HTX | `BTCUSDT` | `@siebly/htx-api` |

## Install from npm

Run it straight away with `npx`:

```bash
npx crypto-orderbook-depth --help
```

Or install it globally to get the `crypto-depth` command:

```bash
npm install -g crypto-orderbook-depth
crypto-depth --help
```

Use it as a library in your own project:

```bash
npm install crypto-orderbook-depth
```

## Quick start

```bash
npm install
npm run build
node dist/cli.js --symbol BTC --notional 100000
```

### JSON output for scripts and monitoring

```bash
node dist/cli.js --symbol ETH --notional 50000 --exchanges hyperliquid,binance,okx,coinbase --json
```

### CLI options

| Flag | Default | Description |
| --- | --- | --- |
| `--symbol <ASSET>` | `BTC` | Base asset to query across exchanges |
| `--notional <USD>` | `100000` | Target USD order size walked across bids and asks |
| `--exchanges <LIST>` | `all` | Comma-separated exchange IDs or `all` |
| `--depth <N>` | `100` | Order book levels requested per exchange |
| `--json` | `false` | Emit structured JSON instead of a table |

## Programmatic usage

```ts
import { fetchAllDepthReports } from 'crypto-orderbook-depth';

const reports = await fetchAllDepthReports({
  symbol: 'SOL',
  notionalUsd: 50_000,
  exchanges: ['hyperliquid', 'binance', 'bybit', 'okx', 'coinbase'],
});

for (const r of reports) {
  if (r.status === 'ok') {
    console.log(
      r.exchange,
      'spread:',
      r.spreadBps?.toFixed(2),
      'bps | buy slip:',
      r.buy?.slippageBps?.toFixed(2),
      'bps',
    );
  }
}
```

## Notes on API keys

Public order book endpoints do not need credentials. If you extend this tool with authenticated endpoints, use strict IP whitelists and grant API keys only the minimum permissions needed for the required capabilities.

## Underlying SDKs

Built with the MIT-licensed TypeScript exchange SDKs from [Siebly](https://siebly.com) ([docs](https://docs.siebly.com/)).

## Licence

MIT
