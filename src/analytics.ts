import { computeDepthReport } from './metrics.js';
import type {
  ExchangeDepthReport,
  ExchangeId,
  NormalizedOrderBook,
} from './types.js';

export type ImbalancePressure = 'bid-heavy' | 'ask-heavy' | 'balanced';

export interface OrderBookImbalance {
  exchange: ExchangeId;
  symbol: string;
  levelsAnalysed: number;
  bidNotionalUsd: number;
  askNotionalUsd: number;
  totalNotionalUsd: number;
  /** Signed imbalance in [-1, 1]: (bidUsd - askUsd) / (bidUsd + askUsd). */
  imbalance: number;
  pressure: ImbalancePressure;
}

export type ExecutionSide = 'buy' | 'sell' | 'roundtrip';

export interface VenueExecutionRank {
  rank: number;
  exchange: ExchangeId;
  market: string;
  fullyFilled: boolean;
  spreadBps: number;
  buySlippageBps: number | null;
  sellSlippageBps: number | null;
  scoreSlippageBps: number;
  latencyMs: number;
}

export interface CrossExchangeLiquiditySummary {
  symbol: string | null;
  notionalUsd: number | null;
  healthyVenues: number;
  erroredVenues: number;
  consolidatedBestBid: { exchange: ExchangeId; price: number } | null;
  consolidatedBestAsk: { exchange: ExchangeId; price: number } | null;
  consolidatedSpreadBps: number | null;
  crossedBook: boolean;
  medianMidPrice: number | null;
  midDispersionBps: number | null;
  totalDepthWithin10BpsUsd: { bids: number; asks: number; total: number };
  totalDepthWithin50BpsUsd: { bids: number; asks: number; total: number };
  bestBuyVenue: { exchange: ExchangeId; slippageBps: number } | null;
  bestSellVenue: { exchange: ExchangeId; slippageBps: number } | null;
  deepestVenue10Bps: { exchange: ExchangeId; depthUsd: number } | null;
}

export interface SlippageCurvePoint {
  notionalUsd: number;
  buySlippageBps: number | null;
  buyFullyFilled: boolean;
  buyLevelsConsumed: number;
  sellSlippageBps: number | null;
  sellFullyFilled: boolean;
  sellLevelsConsumed: number;
}

function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Compute top-of-book USD notional imbalance for a normalized order book.
 * Positive values indicate heavier bid liquidity; negative values indicate heavier ask liquidity.
 */
export function computeOrderBookImbalance(
  book: NormalizedOrderBook,
  levels = 10,
): OrderBookImbalance {
  if (!Number.isInteger(levels) || levels < 1) {
    throw new RangeError('levels must be a positive integer');
  }

  const bids = [...book.bids]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, levels);

  const asks = [...book.asks]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.size) && l.price > 0 && l.size > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, levels);

  const bidNotionalUsd = bids.reduce((sum, l) => sum + l.price * l.size, 0);
  const askNotionalUsd = asks.reduce((sum, l) => sum + l.price * l.size, 0);
  const totalNotionalUsd = bidNotionalUsd + askNotionalUsd;
  const imbalance =
    totalNotionalUsd > 0 ? (bidNotionalUsd - askNotionalUsd) / totalNotionalUsd : 0;

  let pressure: ImbalancePressure = 'balanced';
  if (imbalance >= 0.1) pressure = 'bid-heavy';
  else if (imbalance <= -0.1) pressure = 'ask-heavy';

  return {
    exchange: book.exchange,
    symbol: book.symbol,
    levelsAnalysed: Math.max(bids.length, asks.length),
    bidNotionalUsd,
    askNotionalUsd,
    totalNotionalUsd,
    imbalance,
    pressure,
  };
}

/**
 * Rank healthy venues by simulated execution slippage for buy, sell, or roundtrip orders.
 * Fully filled venues always rank ahead of partial fills; ties break on tighter spread then latency.
 */
export function rankVenuesByExecutionCost(
  reports: readonly ExchangeDepthReport[],
  side: ExecutionSide = 'roundtrip',
): VenueExecutionRank[] {
  const candidates = reports
    .filter((r) => r.status === 'ok' && r.spreadBps !== undefined)
    .map((r) => {
      const buySlip = r.buy?.slippageBps ?? null;
      const sellSlip = r.sell?.slippageBps ?? null;
      const buyFull = r.buy?.fullyFilled ?? false;
      const sellFull = r.sell?.fullyFilled ?? false;

      let fullyFilled = false;
      let scoreSlippageBps = Number.POSITIVE_INFINITY;

      if (side === 'buy') {
        fullyFilled = buyFull;
        if (buySlip !== null) scoreSlippageBps = buySlip;
      } else if (side === 'sell') {
        fullyFilled = sellFull;
        if (sellSlip !== null) scoreSlippageBps = sellSlip;
      } else {
        fullyFilled = buyFull && sellFull;
        if (buySlip !== null && sellSlip !== null) {
          scoreSlippageBps = (buySlip + sellSlip) / 2;
        }
      }

      return {
        exchange: r.exchange,
        market: r.market,
        fullyFilled,
        spreadBps: r.spreadBps as number,
        buySlippageBps: buySlip,
        sellSlippageBps: sellSlip,
        scoreSlippageBps,
        latencyMs: r.latencyMs,
      };
    })
    .filter((c) => Number.isFinite(c.scoreSlippageBps));

  candidates.sort((a, b) => {
    if (a.fullyFilled !== b.fullyFilled) return a.fullyFilled ? -1 : 1;
    if (a.scoreSlippageBps !== b.scoreSlippageBps) return a.scoreSlippageBps - b.scoreSlippageBps;
    if (a.spreadBps !== b.spreadBps) return a.spreadBps - b.spreadBps;
    return a.latencyMs - b.latencyMs;
  });

  return candidates.map((c, idx) => ({ rank: idx + 1, ...c }));
}

/**
 * Summarise consolidated cross-exchange liquidity, BBO, dispersion, and best execution venues.
 */
export function summariseCrossExchangeLiquidity(
  reports: readonly ExchangeDepthReport[],
): CrossExchangeLiquiditySummary {
  const healthy = reports.filter(
    (r) =>
      r.status === 'ok' &&
      r.bestBid !== undefined &&
      r.bestAsk !== undefined &&
      r.midPrice !== undefined,
  );
  const erroredVenues = reports.length - healthy.length;

  if (healthy.length === 0) {
    return {
      symbol: reports[0]?.symbol ?? null,
      notionalUsd: reports[0]?.notionalUsd ?? null,
      healthyVenues: 0,
      erroredVenues,
      consolidatedBestBid: null,
      consolidatedBestAsk: null,
      consolidatedSpreadBps: null,
      crossedBook: false,
      medianMidPrice: null,
      midDispersionBps: null,
      totalDepthWithin10BpsUsd: { bids: 0, asks: 0, total: 0 },
      totalDepthWithin50BpsUsd: { bids: 0, asks: 0, total: 0 },
      bestBuyVenue: null,
      bestSellVenue: null,
      deepestVenue10Bps: null,
    };
  }

  let bestBid: { exchange: ExchangeId; price: number } = {
    exchange: healthy[0].exchange,
    price: healthy[0].bestBid as number,
  };
  let bestAsk: { exchange: ExchangeId; price: number } = {
    exchange: healthy[0].exchange,
    price: healthy[0].bestAsk as number,
  };

  let bids10 = 0;
  let asks10 = 0;
  let bids50 = 0;
  let asks50 = 0;
  let deepestVenue10Bps: { exchange: ExchangeId; depthUsd: number } | null = null;

  const mids: number[] = [];

  for (const r of healthy) {
    const bid = r.bestBid as number;
    const ask = r.bestAsk as number;
    const mid = r.midPrice as number;
    mids.push(mid);

    if (bid > bestBid.price) bestBid = { exchange: r.exchange, price: bid };
    if (ask < bestAsk.price) bestAsk = { exchange: r.exchange, price: ask };

    const d10b = r.depthWithin10BpsUsd?.bids ?? 0;
    const d10a = r.depthWithin10BpsUsd?.asks ?? 0;
    const d50b = r.depthWithin50BpsUsd?.bids ?? 0;
    const d50a = r.depthWithin50BpsUsd?.asks ?? 0;

    bids10 += d10b;
    asks10 += d10a;
    bids50 += d50b;
    asks50 += d50a;

    const venueDepth10 = d10b + d10a;
    if (!deepestVenue10Bps || venueDepth10 > deepestVenue10Bps.depthUsd) {
      deepestVenue10Bps = { exchange: r.exchange, depthUsd: venueDepth10 };
    }
  }

  mids.sort((a, b) => a - b);
  const medianMidPrice = median(mids);
  const minMid = mids[0];
  const maxMid = mids[mids.length - 1];
  const midDispersionBps =
    medianMidPrice > 0 ? ((maxMid - minMid) / medianMidPrice) * 10_000 : 0;

  const consolidatedMid = (bestBid.price + bestAsk.price) / 2;
  const consolidatedSpreadBps =
    consolidatedMid > 0 ? ((bestAsk.price - bestBid.price) / consolidatedMid) * 10_000 : 0;

  const buyRanked = rankVenuesByExecutionCost(healthy, 'buy');
  const sellRanked = rankVenuesByExecutionCost(healthy, 'sell');

  const bestBuyVenue =
    buyRanked[0] && buyRanked[0].buySlippageBps !== null
      ? { exchange: buyRanked[0].exchange, slippageBps: buyRanked[0].buySlippageBps }
      : null;

  const bestSellVenue =
    sellRanked[0] && sellRanked[0].sellSlippageBps !== null
      ? { exchange: sellRanked[0].exchange, slippageBps: sellRanked[0].sellSlippageBps }
      : null;

  return {
    symbol: healthy[0].symbol,
    notionalUsd: healthy[0].notionalUsd,
    healthyVenues: healthy.length,
    erroredVenues,
    consolidatedBestBid: bestBid,
    consolidatedBestAsk: bestAsk,
    consolidatedSpreadBps,
    crossedBook: bestBid.price > bestAsk.price,
    medianMidPrice,
    midDispersionBps,
    totalDepthWithin10BpsUsd: { bids: bids10, asks: asks10, total: bids10 + asks10 },
    totalDepthWithin50BpsUsd: { bids: bids50, asks: asks50, total: bids50 + asks50 },
    bestBuyVenue,
    bestSellVenue,
    deepestVenue10Bps,
  };
}

/**
 * Evaluate simulated buy and sell slippage across a sorted ladder of USD notional sizes.
 */
export function buildSlippageCurve(
  book: NormalizedOrderBook,
  notionalsUsd: readonly number[],
): SlippageCurvePoint[] {
  if (notionalsUsd.length === 0) {
    throw new RangeError('notionalsUsd must contain at least one positive number');
  }

  const sorted = [...notionalsUsd].sort((a, b) => a - b);
  return sorted.map((notionalUsd) => {
    if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) {
      throw new RangeError('Each notionalUsd must be a positive finite number');
    }
    const report = computeDepthReport(book, notionalUsd);
    return {
      notionalUsd,
      buySlippageBps: report.buy?.slippageBps ?? null,
      buyFullyFilled: report.buy?.fullyFilled ?? false,
      buyLevelsConsumed: report.buy?.levelsConsumed ?? 0,
      sellSlippageBps: report.sell?.slippageBps ?? null,
      sellFullyFilled: report.sell?.fullyFilled ?? false,
      sellLevelsConsumed: report.sell?.levelsConsumed ?? 0,
    };
  });
}
