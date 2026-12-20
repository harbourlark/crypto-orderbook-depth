import { fetchExchangeOrderBook } from './exchanges.js';
import { computeDepthReport } from './metrics.js';
import {
  ALL_EXCHANGES,
  type DepthQueryOptions,
  type ExchangeDepthReport,
} from './types.js';

export * from './types.js';
export { fetchExchangeOrderBook } from './exchanges.js';
export { computeDepthReport } from './metrics.js';

export async function fetchAllDepthReports(
  options: DepthQueryOptions,
): Promise<ExchangeDepthReport[]> {
  const exchanges = options.exchanges?.length
    ? options.exchanges
    : [...ALL_EXCHANGES];
  const depth = options.depth ?? 100;

  const settled = await Promise.all(
    exchanges.map(async (exchange): Promise<ExchangeDepthReport> => {
      const started = performance.now();
      try {
        const book = await fetchExchangeOrderBook(exchange, options.symbol, depth);
        return computeDepthReport(book, options.notionalUsd);
      } catch (err) {
        return {
          exchange,
          market: options.symbol.toUpperCase(),
          symbol: options.symbol.toUpperCase(),
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
          latencyMs: Math.round(performance.now() - started),
          notionalUsd: options.notionalUsd,
        };
      }
    }),
  );

  return settled.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ok' ? -1 : 1;
    const aSlip =
      ((a.buy?.slippageBps ?? 9999) + (a.sell?.slippageBps ?? 9999)) / 2;
    const bSlip =
      ((b.buy?.slippageBps ?? 9999) + (b.sell?.slippageBps ?? 9999)) / 2;
    return aSlip - bSlip;
  });
}
