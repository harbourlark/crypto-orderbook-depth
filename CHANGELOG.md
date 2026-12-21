# Changelog

## 0.1.1 - 2026-12-21

- Reuse SDK clients lazily across order book fetches via an internal client cache (with `resetExchangeClients()` export).
- Add per-exchange `timeoutMs` and `AbortSignal` support to `fetchAllDepthReports`.
- Add strict input validation and exchange deduplication in `src/validation.ts`.
- Harden CLI argument parsing (`-v` / `--version`, `--timeout`, unknown flag rejection with exit code 2, and `realpathSync` entrypoint guard).
- Add live mainnet smoke check (`npm run smoke`), `SECURITY.md`, `CONTRIBUTING.md`, and expanded documentation covering all 10 active Siebly SDKs.

## 0.1.0 - 2026-12-19

- Initial release supporting live L2 order book depth, spread, and notional slippage simulation across 10 exchanges.
