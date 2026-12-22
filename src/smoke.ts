import {
  fetchAllDepthReports,
  normalizeBaseSymbol,
  rankVenuesByExecutionCost,
  summariseCrossExchangeLiquidity,
  validateDepth,
  validateExchanges,
  validateNotionalUsd,
  validateTimeoutMs,
} from './index.js';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Smoke assertion failed: ${message}`);
  }
}

function assertThrows(fn: () => void, label: string): void {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, `Expected ${label} to throw`);
}

async function main(): Promise<void> {
  // 1. Validation guardrails
  assert(normalizeBaseSymbol('btc-usdt') === 'BTC', 'normalizeBaseSymbol btc-usdt');
  assert(normalizeBaseSymbol('eth_perp') === 'ETH', 'normalizeBaseSymbol eth_perp');
  assertThrows(() => normalizeBaseSymbol('bad!symbol'), 'invalid symbol');
  assertThrows(() => validateNotionalUsd(0), 'zero notional');
  assertThrows(() => validateDepth(1000), 'excessive depth');
  assertThrows(() => validateTimeoutMs(50), 'too-low timeout');
  assertThrows(
    () => validateExchanges(['hyperliquid', 'unknown' as never]),
    'unknown exchange',
  );
  assert(
    validateExchanges(['hyperliquid', 'hyperliquid', 'okx']).length === 2,
    'exchange dedupe',
  );

  // 2. Live mainnet L2 depth check across Hyperliquid, OKX, and Kraken
  const reports = await fetchAllDepthReports({
    symbol: 'BTC',
    notionalUsd: 50_000,
    exchanges: ['hyperliquid', 'okx', 'kraken'],
    depth: 50,
    timeoutMs: 8_000,
  });

  assert(reports.length === 3, `Expected 3 reports, got ${reports.length}`);
  for (const r of reports) {
    assert(r.status === 'ok', `${r.exchange} failed: ${r.error ?? 'unknown'}`);
    assert((r.midPrice ?? 0) > 0, `${r.exchange} midPrice > 0`);
    assert((r.bestBid ?? 0) > 0 && (r.bestAsk ?? 0) > 0, `${r.exchange} bestBid/bestAsk > 0`);
    assert((r.levelsFetched?.bids ?? 0) > 0, `${r.exchange} bids fetched > 0`);
    assert((r.levelsFetched?.asks ?? 0) > 0, `${r.exchange} asks fetched > 0`);
    console.log(
      `PASS ${r.exchange} (${r.market}): mid=${r.midPrice?.toFixed(2)} spread=${r.spreadBps?.toFixed(2)}bps latency=${r.latencyMs}ms`,
    );
  }

  // 3. Cross-exchange liquidity summary and execution ranking over live reports
  const summary = summariseCrossExchangeLiquidity(reports);
  assert(summary.healthyVenues === 3, `Expected 3 healthy venues, got ${summary.healthyVenues}`);
  assert((summary.medianMidPrice ?? 0) > 0, 'medianMidPrice > 0');
  assert(summary.consolidatedBestBid !== null && summary.consolidatedBestAsk !== null, 'consolidated BBO');
  const ranked = rankVenuesByExecutionCost(reports, 'roundtrip');
  assert(ranked.length === 3 && ranked[0].rank === 1, 'execution ranking');
  console.log(
    `PASS summary venues=${summary.healthyVenues} medianMid=${summary.medianMidPrice?.toFixed(2)} dispersion=${summary.midDispersionBps?.toFixed(2)}bps topVenue=${ranked[0].exchange}`,
  );
  console.log('ALL SMOKE CHECKS PASSED');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
