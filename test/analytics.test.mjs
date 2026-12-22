import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_EXCHANGES,
  computeDepthReport,
  normalizeBaseSymbol,
  validateDepth,
  validateExchanges,
  validateNotionalUsd,
  validateTimeoutMs,
} from '../dist/index.js';
import {
  buildSlippageCurve,
  computeOrderBookImbalance,
  rankVenuesByExecutionCost,
  summariseCrossExchangeLiquidity,
} from '../dist/analytics.js';
import { CliUsageError, parseArgs } from '../dist/cli.js';

function sampleBook(exchange, bestBid, bestAsk, bidQty = 5, askQty = 5) {
  return {
    exchange,
    market: exchange === 'hyperliquid' ? 'BTC-PERP' : 'BTCUSDT',
    symbol: 'BTC',
    bids: [
      { price: bestBid, size: bidQty },
      { price: bestBid - 10, size: bidQty * 2 },
      { price: bestBid - 40, size: bidQty * 4 },
    ],
    asks: [
      { price: bestAsk, size: askQty },
      { price: bestAsk + 10, size: askQty * 2 },
      { price: bestAsk + 40, size: askQty * 4 },
    ],
    latencyMs: 42,
    timestampMs: 1_700_000_000_000,
  };
}

test('validation covers all 10 active Siebly exchanges and rejects bad inputs', () => {
  assert.equal(ALL_EXCHANGES.length, 10);
  assert.deepEqual(validateExchanges(undefined), ALL_EXCHANGES);
  assert.deepEqual(validateExchanges(['hyperliquid', 'okx', 'hyperliquid']), ['hyperliquid', 'okx']);
  assert.equal(normalizeBaseSymbol('btc-usdt'), 'BTC');
  assert.equal(normalizeBaseSymbol('eth_perp'), 'ETH');
  assert.throws(() => normalizeBaseSymbol('bad!symbol'));
  assert.throws(() => validateNotionalUsd(0));
  assert.throws(() => validateDepth(501));
  assert.throws(() => validateTimeoutMs(100));
  assert.throws(() => validateExchanges(['hyperliquid', 'unknown']));
});

test('computeDepthReport calculates exact mid, spread, VWAP slippage, and empty book errors', () => {
  const book = sampleBook('hyperliquid', 100_000, 100_010, 1, 1);
  const report = computeDepthReport(book, 150_000);
  assert.equal(report.status, 'ok');
  assert.equal(report.midPrice, 100_005);
  assert.ok(report.spreadBps > 0.99 && report.spreadBps < 1.01);
  assert.equal(report.buy.fullyFilled, true);
  assert.equal(report.buy.levelsConsumed, 2);
  assert.ok(report.buy.slippageBps > 0);
  assert.ok(report.depthWithin10BpsUsd.bids > 0);
  assert.ok(report.depthWithin50BpsUsd.asks >= report.depthWithin10BpsUsd.asks);

  const emptyReport = computeDepthReport({ ...book, bids: [] }, 50_000);
  assert.equal(emptyReport.status, 'error');
});

test('computeOrderBookImbalance classifies bid-heavy, ask-heavy, and balanced books', () => {
  const bidHeavy = computeOrderBookImbalance(sampleBook('hyperliquid', 100_000, 100_010, 10, 2), 2);
  assert.equal(bidHeavy.pressure, 'bid-heavy');
  assert.ok(bidHeavy.imbalance > 0.5);
  assert.equal(bidHeavy.levelsAnalysed, 2);

  const askHeavy = computeOrderBookImbalance(sampleBook('okx', 100_000, 100_010, 2, 10), 2);
  assert.equal(askHeavy.pressure, 'ask-heavy');
  assert.ok(askHeavy.imbalance < -0.5);

  const balanced = computeOrderBookImbalance(sampleBook('kraken', 100_000, 100_002, 5, 5), 3);
  assert.equal(balanced.pressure, 'balanced');
  assert.throws(() => computeOrderBookImbalance(sampleBook('binance', 100_000, 100_002), 0));
});

test('rankVenuesByExecutionCost ranks full fills ahead of partial fills and ignores errors', () => {
  const tight = computeDepthReport(sampleBook('hyperliquid', 100_000, 100_002, 5, 5), 100_000);
  const wide = computeDepthReport(sampleBook('okx', 99_990, 100_020, 5, 5), 100_000);
  const partial = computeDepthReport(sampleBook('kraken', 100_000, 100_001, 0.1, 0.1), 100_000);
  const errored = {
    exchange: 'htx',
    market: 'BTC',
    symbol: 'BTC',
    status: 'error',
    error: 'timeout',
    latencyMs: 8000,
    notionalUsd: 100_000,
  };

  const ranked = rankVenuesByExecutionCost([errored, partial, wide, tight], 'roundtrip');
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].exchange, 'hyperliquid');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].exchange, 'okx');
  assert.equal(ranked[2].exchange, 'kraken');
  assert.equal(ranked[2].fullyFilled, false);
});

test('summariseCrossExchangeLiquidity computes consolidated BBO, crossed book, dispersion, and depth', () => {
  const r1 = computeDepthReport(sampleBook('hyperliquid', 100_020, 100_030, 5, 5), 100_000);
  const r2 = computeDepthReport(sampleBook('binance', 100_000, 100_010, 8, 8), 100_000);
  const r3 = computeDepthReport(sampleBook('okx', 99_990, 100_005, 4, 4), 100_000);

  const summary = summariseCrossExchangeLiquidity([r1, r2, r3]);
  assert.equal(summary.healthyVenues, 3);
  assert.equal(summary.erroredVenues, 0);
  assert.equal(summary.consolidatedBestBid.exchange, 'hyperliquid');
  assert.equal(summary.consolidatedBestBid.price, 100_020);
  assert.equal(summary.consolidatedBestAsk.exchange, 'okx');
  assert.equal(summary.consolidatedBestAsk.price, 100_005);
  assert.equal(summary.crossedBook, true);
  assert.ok(summary.consolidatedSpreadBps < 0);
  assert.equal(summary.medianMidPrice, 100_005);
  assert.ok(summary.midDispersionBps > 0);
  assert.equal(summary.deepestVenue10Bps.exchange, 'binance');
  assert.ok(summary.totalDepthWithin50BpsUsd.total >= summary.totalDepthWithin10BpsUsd.total);
});

test('buildSlippageCurve evaluates sorted notional sizes monotonically', () => {
  const book = sampleBook('hyperliquid', 100_000, 100_010, 1, 1);
  const curve = buildSlippageCurve(book, [250_000, 50_000, 150_000]);
  assert.deepEqual(
    curve.map((p) => p.notionalUsd),
    [50_000, 150_000, 250_000],
  );
  assert.ok(curve[0].buySlippageBps <= curve[1].buySlippageBps);
  assert.ok(curve[1].buySlippageBps <= curve[2].buySlippageBps);
  assert.throws(() => buildSlippageCurve(book, []));
  assert.throws(() => buildSlippageCurve(book, [-100]));
});

test('CLI parseArgs handles --summary, --json, --exchanges, and rejects bad flags', () => {
  const parsed = parseArgs([
    '--symbol',
    'eth-usdt',
    '--notional',
    '50000',
    '--exchanges',
    'hyperliquid,okx',
    '--depth',
    '50',
    '--timeout',
    '5000',
    '--summary',
    '--json',
  ]);
  assert.equal(parsed.symbol, 'ETH');
  assert.equal(parsed.notionalUsd, 50_000);
  assert.deepEqual(parsed.exchanges, ['hyperliquid', 'okx']);
  assert.equal(parsed.depth, 50);
  assert.equal(parsed.timeoutMs, 5000);
  assert.equal(parsed.summary, true);
  assert.equal(parsed.json, true);

  assert.equal(parseArgs(['--version']).action, 'version');
  assert.equal(parseArgs(['-h']).action, 'help');
  assert.throws(() => parseArgs(['--nope']), CliUsageError);
  assert.throws(() => parseArgs(['--symbol']), CliUsageError);
});
