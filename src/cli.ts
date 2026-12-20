#!/usr/bin/env node
import { fetchAllDepthReports } from './index.js';
import { ALL_EXCHANGES, type ExchangeDepthReport, type ExchangeId } from './types.js';

function printHelp(): void {
  console.log(`crypto-depth - Measure live L2 order book depth and execution slippage across 10 exchanges

Usage:
  crypto-depth [options]

Options:
  --symbol <ASSET>       Base asset to inspect (default: BTC)
  --notional <USD>       Order size in USD to simulate on bid & ask books (default: 100000)
  --exchanges <LIST>     Comma-separated exchanges or "all" (default: all)
                         Supported: ${ALL_EXCHANGES.join(', ')}
  --depth <N>            Order book levels requested per exchange (default: 100)
  --json                 Emit machine-readable JSON
  -h, --help             Show this help message
`);
}

function parseArgs(argv: string[]): {
  symbol: string;
  notionalUsd: number;
  exchanges: ExchangeId[];
  depth: number;
  json: boolean;
} {
  let symbol = 'BTC';
  let notionalUsd = 100_000;
  let exchanges: ExchangeId[] = [...ALL_EXCHANGES];
  let depth = 100;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--symbol' && argv[i + 1]) {
      symbol = argv[++i];
    } else if (arg === '--notional' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid --notional value: ${argv[i]}`);
      }
      notionalUsd = parsed;
    } else if (arg === '--depth' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid --depth value: ${argv[i]}`);
      }
      depth = Math.floor(parsed);
    } else if (arg === '--exchanges' && argv[i + 1]) {
      const raw = argv[++i].trim().toLowerCase();
      if (raw !== 'all') {
        const picked = raw.split(',').map((s) => s.trim()).filter(Boolean);
        const invalid = picked.filter(
          (p) => !ALL_EXCHANGES.includes(p as ExchangeId),
        );
        if (invalid.length) {
          throw new Error(
            `Unknown exchange(s): ${invalid.join(', ')}. Supported: ${ALL_EXCHANGES.join(', ')}`,
          );
        }
        exchanges = picked as ExchangeId[];
      }
    }
  }

  return { symbol, notionalUsd, exchanges, depth, json };
}

function fmtUsd(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '-';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function fmtBps(value: number | null | undefined, full = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const suffix = full ? '' : '*';
  return `${value.toFixed(2)}${suffix}`;
}

function printTable(reports: ExchangeDepthReport[], symbol: string, notionalUsd: number): void {
  console.log(`\nOrder Book Depth & Slippage Report: ${symbol.toUpperCase()} | Notional: $${notionalUsd.toLocaleString('en-US')}`);
  console.log('(* indicates the fetched order book levels did not cover the full target notional)\n');

  const headers = [
    'Exchange',
    'Market',
    'Mid',
    'Spread(bps)',
    'BuySlip(bps)',
    'SellSlip(bps)',
    '+/-10bps($)',
    '+/-50bps($)',
    'ms',
  ];

  const rows = reports.map((r) => {
    if (r.status === 'error') {
      return [
        r.exchange,
        r.market,
        'ERR',
        '-',
        '-',
        '-',
        '-',
        '-',
        String(r.latencyMs),
      ];
    }
    const d10 = (r.depthWithin10BpsUsd?.bids ?? 0) + (r.depthWithin10BpsUsd?.asks ?? 0);
    const d50 = (r.depthWithin50BpsUsd?.bids ?? 0) + (r.depthWithin50BpsUsd?.asks ?? 0);
    return [
      r.exchange,
      r.market,
      r.midPrice !== undefined ? r.midPrice.toFixed(2) : '-',
      fmtBps(r.spreadBps),
      fmtBps(r.buy?.slippageBps, r.buy?.fullyFilled ?? false),
      fmtBps(r.sell?.slippageBps, r.sell?.fullyFilled ?? false),
      fmtUsd(d10),
      fmtUsd(d50),
      String(r.latencyMs),
    ];
  });

  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...rows.map((row) => row[idx].length)),
  );

  const line = (cols: string[]) =>
    cols.map((c, idx) => (idx <= 1 ? c.padEnd(widths[idx]) : c.padStart(widths[idx]))).join('  ');

  console.log(line(headers));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of rows) {
    console.log(line(row));
  }

  const errors = reports.filter((r) => r.status === 'error');
  if (errors.length > 0) {
    console.log('\nErrors:');
    for (const e of errors) {
      console.log(`  ${e.exchange}: ${e.error}`);
    }
  }
  console.log('');
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const reports = await fetchAllDepthReports(opts);
  if (opts.json) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    printTable(reports, opts.symbol, opts.notionalUsd);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
