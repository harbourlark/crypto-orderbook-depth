# Contributing

Contributions are welcome.

## Local workflow

1. Install dependencies: `npm install`
2. Run typechecks: `npm run typecheck`
3. Build output: `npm run build`
4. Run the live mainnet smoke check: `npm run smoke`

## Guidelines

- Keep TypeScript strict and idiomatic, reusing exported types from each exchange SDK.
- Keep all 10 active exchange adapters (`hyperliquid`, `binance`, `bybit`, `okx`, `bitget`, `kucoin`, `gate`, `coinbase`, `kraken`, `htx`) in sync when changing shared interfaces.
- Avoid hardcoding exchange REST or WebSocket URLs; let the underlying SDKs manage transport and endpoints.
