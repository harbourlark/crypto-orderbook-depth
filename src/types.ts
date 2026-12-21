export type ExchangeId =
  | 'hyperliquid'
  | 'binance'
  | 'bybit'
  | 'okx'
  | 'bitget'
  | 'kucoin'
  | 'gate'
  | 'coinbase'
  | 'kraken'
  | 'htx';

export const ALL_EXCHANGES: readonly ExchangeId[] = [
  'hyperliquid',
  'binance',
  'bybit',
  'okx',
  'bitget',
  'kucoin',
  'gate',
  'coinbase',
  'kraken',
  'htx',
] as const;

export interface BookLevel {
  price: number;
  size: number;
}

export interface NormalizedOrderBook {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  latencyMs: number;
  timestampMs: number;
}

export interface SideSlippage {
  filledNotionalUsd: number;
  filledBaseQty: number;
  vwap: number | null;
  slippageBps: number | null;
  fullyFilled: boolean;
  levelsConsumed: number;
}

export interface ExchangeDepthReport {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  status: 'ok' | 'error';
  error?: string;
  latencyMs: number;
  bestBid?: number;
  bestAsk?: number;
  midPrice?: number;
  spreadBps?: number;
  notionalUsd: number;
  buy?: SideSlippage;
  sell?: SideSlippage;
  depthWithin10BpsUsd?: { bids: number; asks: number };
  depthWithin50BpsUsd?: { bids: number; asks: number };
  levelsFetched?: { bids: number; asks: number };
}

export interface DepthQueryOptions {
  symbol: string;
  notionalUsd: number;
  exchanges?: ExchangeId[];
  depth?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}
