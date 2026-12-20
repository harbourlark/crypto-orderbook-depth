import type {
  BookLevel,
  ExchangeDepthReport,
  NormalizedOrderBook,
  SideSlippage,
} from './types.js';

function simulateMarketOrder(
  levels: BookLevel[],
  targetNotionalUsd: number,
  midPrice: number,
  side: 'buy' | 'sell',
): SideSlippage {
  let remainingUsd = targetNotionalUsd;
  let filledUsd = 0;
  let filledBase = 0;
  let levelsConsumed = 0;

  for (const level of levels) {
    if (remainingUsd <= 0) break;
    if (!Number.isFinite(level.price) || !Number.isFinite(level.size) || level.price <= 0 || level.size <= 0) {
      continue;
    }

    const levelNotional = level.price * level.size;
    levelsConsumed += 1;

    if (levelNotional >= remainingUsd) {
      const baseTaken = remainingUsd / level.price;
      filledUsd += remainingUsd;
      filledBase += baseTaken;
      remainingUsd = 0;
      break;
    } else {
      filledUsd += levelNotional;
      filledBase += level.size;
      remainingUsd -= levelNotional;
    }
  }

  if (filledBase <= 0 || filledUsd <= 0) {
    return {
      filledNotionalUsd: 0,
      filledBaseQty: 0,
      vwap: null,
      slippageBps: null,
      fullyFilled: false,
      levelsConsumed,
    };
  }

  const vwap = filledUsd / filledBase;
  const rawSlippage =
    side === 'buy'
      ? ((vwap - midPrice) / midPrice) * 10_000
      : ((midPrice - vwap) / midPrice) * 10_000;

  return {
    filledNotionalUsd: filledUsd,
    filledBaseQty: filledBase,
    vwap,
    slippageBps: Math.max(0, rawSlippage),
    fullyFilled: remainingUsd <= 1e-6,
    levelsConsumed,
  };
}

function depthWithinBps(
  levels: BookLevel[],
  midPrice: number,
  bps: number,
  side: 'bids' | 'asks',
): number {
  const limitPrice =
    side === 'bids'
      ? midPrice * (1 - bps / 10_000)
      : midPrice * (1 + bps / 10_000);

  let totalUsd = 0;
  for (const level of levels) {
    if (side === 'bids' && level.price < limitPrice) break;
    if (side === 'asks' && level.price > limitPrice) break;
    totalUsd += level.price * level.size;
  }
  return totalUsd;
}

export function computeDepthReport(
  book: NormalizedOrderBook,
  notionalUsd: number,
): ExchangeDepthReport {
  const bids = [...book.bids]
    .filter((l) => l.price > 0 && l.size > 0)
    .sort((a, b) => b.price - a.price);
  const asks = [...book.asks]
    .filter((l) => l.price > 0 && l.size > 0)
    .sort((a, b) => a.price - b.price);

  if (bids.length === 0 || asks.length === 0) {
    return {
      exchange: book.exchange,
      market: book.market,
      symbol: book.symbol,
      status: 'error',
      error: 'Empty order book returned',
      latencyMs: book.latencyMs,
      notionalUsd,
    };
  }

  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  const midPrice = (bestBid + bestAsk) / 2;
  const spreadBps = ((bestAsk - bestBid) / midPrice) * 10_000;

  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    status: 'ok',
    latencyMs: book.latencyMs,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps,
    notionalUsd,
    buy: simulateMarketOrder(asks, notionalUsd, midPrice, 'buy'),
    sell: simulateMarketOrder(bids, notionalUsd, midPrice, 'sell'),
    depthWithin10BpsUsd: {
      bids: depthWithinBps(bids, midPrice, 10, 'bids'),
      asks: depthWithinBps(asks, midPrice, 10, 'asks'),
    },
    depthWithin50BpsUsd: {
      bids: depthWithinBps(bids, midPrice, 50, 'bids'),
      asks: depthWithinBps(asks, midPrice, 50, 'asks'),
    },
    levelsFetched: {
      bids: bids.length,
      asks: asks.length,
    },
  };
}
