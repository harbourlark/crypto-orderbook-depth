import { fetchExchangeOrderBook, resetExchangeClients } from './exchanges.js';
import { computeDepthReport } from './metrics.js';
import type { DepthQueryOptions, ExchangeDepthReport } from './types.js';
import {
  normalizeBaseSymbol,
  validateDepth,
  validateExchanges,
  validateNotionalUsd,
  validateTimeoutMs,
} from './validation.js';

export * from './types.js';
export * from './validation.js';
export * from './analytics.js';
export { fetchExchangeOrderBook, resetExchangeClients };
export { computeDepthReport };

function withTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new Error(`${label} aborted`));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    const onAbort = () => {
      cleanup();
      reject(new Error(`${label} aborted`));
    };

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (err) => {
        cleanup();
        reject(err);
      },
    );
  });
}

export async function fetchAllDepthReports(
  options: DepthQueryOptions,
): Promise<ExchangeDepthReport[]> {
  const symbol = normalizeBaseSymbol(options.symbol);
  const notionalUsd = validateNotionalUsd(options.notionalUsd);
  const exchanges = validateExchanges(options.exchanges);
  const depth = validateDepth(options.depth);
  const timeoutMs = validateTimeoutMs(options.timeoutMs);

  const settled = await Promise.all(
    exchanges.map(async (exchange): Promise<ExchangeDepthReport> => {
      const started = performance.now();
      try {
        const book = await withTimeoutAndAbort(
          fetchExchangeOrderBook(exchange, symbol, depth),
          timeoutMs,
          `${exchange} order book request`,
          options.signal,
        );
        return computeDepthReport(book, notionalUsd);
      } catch (err) {
        return {
          exchange,
          market: symbol,
          symbol,
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
          latencyMs: Math.round(performance.now() - started),
          notionalUsd,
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
