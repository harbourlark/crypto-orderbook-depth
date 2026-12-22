#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_EXCHANGES,
  DEFAULT_DEPTH,
  DEFAULT_TIMEOUT_MS,
  fetchAllDepthReports,
  normalizeBaseSymbol,
  summariseCrossExchangeLiquidity,
  validateDepth,
  validateExchanges,
  validateNotionalUsd,
  validateTimeoutMs,
  type CrossExchangeLiquiditySummary,
  type ExchangeDepthReport,
  type ExchangeId,
} from './index.js';

function getPackageVersion(): string {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(readFileSync(resolve(dir, '../package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function printHelp(): void {
  console.log(`crypto-depth - Measure live L2 order book depth and execution slippage across 10 exchanges

Usage:
  crypto-depth [options]

Options:
  --symbol <ASSET>       Base asset to inspect (default: BTC)
  --notional <USD>       Order size in USD to simulate on bid & ask books (default: 100000)
  --exchanges <LIST>     Comma-separated exchanges or "all" (default: all)
                         Supported: ${ALL_EXCHANGES.join(', ')}
  --depth <N>            Order book levels requested per exchange (default: ${DEFAULT_DEPTH})
  --timeout <MS>         Per-exchange request timeout in ms (default: ${DEFAULT_TIMEOUT_MS})
  --summary              Include consolidated cross-exchange liquidity summary
  --json                 Emit machine-readable JSON
  -v, --version          Print CLI version
  -h, --help             Show this help message
`);
}

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

export function parseArgs(argv: string[]): {
  symbol: string;
  notionalUsd: number;
  exchanges: ExchangeId[];
  depth: number;
  timeoutMs: number;
  summary: boolean;
  json: boolean;
  action?: 'help' | 'version';
} {
  let symbol = 'BTC';
  let notionalUsd = 100_000;
  let exchanges: ExchangeId[] = [...ALL_EXCHANGES];
  let depth = DEFAULT_DEPTH;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let summary = false;
  let json = false;

  const requireValue = (flag: string, next: string | undefined): string => {
    if (!next || next.startsWith('-')) {
      throw new CliUsageError(`Missing value for ${flag}`);
    }
    return next;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      return { symbol, notionalUsd, exchanges, depth, timeoutMs, summary, json, action: 'help' };
    }
    if (arg === '-v' || arg === '--version') {
      return { symbol, notionalUsd, exchanges, depth, timeoutMs, summary, json, action: 'version' };
    }
    if (arg === '--json') {
      json = true;
    } else if (arg === '--summary') {
      summary = true;
    } else if (arg === '--symbol') {
      symbol = normalizeBaseSymbol(requireValue(arg, argv[++i]));
    } else if (arg === '--notional') {
      notionalUsd = validateNotionalUsd(Number(requireValue(arg, argv[++i])));
    } else if (arg === '--depth') {
      depth = validateDepth(Number(requireValue(arg, argv[++i])));
    } else if (arg === '--timeout') {
      timeoutMs = validateTimeoutMs(Number(requireValue(arg, argv[++i])));
    } else if (arg === '--exchanges') {
      const raw = requireValue(arg, argv[++i]).trim().toLowerCase();
      if (raw !== 'all') {
        const picked = raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean) as ExchangeId[];
        exchanges = validateExchanges(picked);
      }
    } else {
      throw new CliUsageError(`Unknown argument: ${arg}. Run with --help for usage.`);
    }
  }

  return { symbol, notionalUsd, exchanges, depth, timeoutMs, summary, json };
}

function fmtUsd(value: number | undefined): string {
  if (value === undefined) return '-';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function fmtBps(value: number | null | undefined, full = true): string {
  if (value === null || value === undefined) return '-';
  const suffix = full ? '' : '*';
  return `${value.toFixed(2)}${suffix}`;
}

function printSummary(summary: CrossExchangeLiquiditySummary): void {
  console.log('Cross-Exchange Liquidity Summary:');
  console.log(
    `  Venues: ${summary.healthyVenues} ok, ${summary.erroredVenues} error`,
  );
  if (summary.consolidatedBestBid && summary.consolidatedBestAsk) {
    console.log(
      `  Consolidated BBO: bid ${summary.consolidatedBestBid.price.toFixed(2)} (${summary.consolidatedBestBid.exchange}) / ask ${summary.consolidatedBestAsk.price.toFixed(2)} (${summary.consolidatedBestAsk.exchange}) | spread ${fmtBps(summary.consolidatedSpreadBps)} bps${summary.crossedBook ? ' [CROSSED]' : ''}`,
    );
  }
  if (summary.medianMidPrice !== null) {
    console.log(
      `  Median mid: ${summary.medianMidPrice.toFixed(2)} | dispersion: ${fmtBps(summary.midDispersionBps)} bps`,
    );
  }
  console.log(
    `  Aggregate depth: +/-10bps ${fmtUsd(summary.totalDepthWithin10BpsUsd.total)} | +/-50bps ${fmtUsd(summary.totalDepthWithin50BpsUsd.total)}`,
  );
  if (summary.bestBuyVenue && summary.bestSellVenue) {
    console.log(
      `  Lowest slippage: buy ${summary.bestBuyVenue.exchange} (${fmtBps(summary.bestBuyVenue.slippageBps)} bps) | sell ${summary.bestSellVenue.exchange} (${fmtBps(summary.bestSellVenue.slippageBps)} bps)`,
    );
  }
  if (summary.deepestVenue10Bps) {
    console.log(
      `  Deepest +/-10bps venue: ${summary.deepestVenue10Bps.exchange} (${fmtUsd(summary.deepestVenue10Bps.depthUsd)})`,
    );
  }
  console.log('');
}

function printTable(reports: ExchangeDepthReport[], symbol: string, notionalUsd: number): void {
  console.log(
    `\nLive L2 Order Book Depth & Slippage - ${symbol} ($${notionalUsd.toLocaleString('en-US')} notional)\n`,
  );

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

export async function runCli(argv: string[]): Promise<void> {
  const opts = parseArgs(argv);
  if (opts.action === 'help') {
    printHelp();
    return;
  }
  if (opts.action === 'version') {
    console.log(getPackageVersion());
    return;
  }
  const reports = await fetchAllDepthReports({
    symbol: opts.symbol,
    notionalUsd: opts.notionalUsd,
    exchanges: opts.exchanges,
    depth: opts.depth,
    timeoutMs: opts.timeoutMs,
  });
  const summary = opts.summary ? summariseCrossExchangeLiquidity(reports) : undefined;
  if (opts.json) {
    console.log(JSON.stringify(summary ? { reports, summary } : reports, null, 2));
  } else {
    printTable(reports, opts.symbol, opts.notionalUsd);
    if (summary) {
      printSummary(summary);
    }
  }
}

const isEntrypoint = (() => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  runCli(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(err instanceof CliUsageError ? 2 : 1);
  });
}
