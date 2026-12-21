import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';
import type { BookLevel, ExchangeId, NormalizedOrderBook } from './types.js';
import { normalizeBaseSymbol, validateDepth } from './validation.js';

interface ClientCache {
  hyperliquid?: HyperliquidClient;
  binance?: BinanceClient;
  bybit?: BybitClient;
  okx?: OkxClient;
  bitget?: BitgetClient;
  kucoin?: KucoinSpotClient;
  gate?: GateClient;
  coinbase?: CBAdvancedTradeClient;
  kraken?: KrakenSpotClient;
  htx?: HtxSpotClient;
}

const clients: ClientCache = {};

export function resetExchangeClients(): void {
  delete clients.hyperliquid;
  delete clients.binance;
  delete clients.bybit;
  delete clients.okx;
  delete clients.bitget;
  delete clients.kucoin;
  delete clients.gate;
  delete clients.coinbase;
  delete clients.kraken;
  delete clients.htx;
}

function parseTupleLevels(
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
): BookLevel[] {
  const levels: BookLevel[] = [];
  for (const row of rows) {
    const price = Number(row[0]);
    const size = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(size) && price > 0 && size > 0) {
      levels.push({ price, size });
    }
  }
  return levels;
}

export async function fetchExchangeOrderBook(
  exchange: ExchangeId,
  rawSymbol: string,
  rawDepth = 100,
): Promise<NormalizedOrderBook> {
  const base = normalizeBaseSymbol(rawSymbol);
  const depth = validateDepth(rawDepth);
  const started = performance.now();

  switch (exchange) {
    case 'hyperliquid': {
      const client = (clients.hyperliquid ??= new HyperliquidClient());
      const book = await client.getOrderBook({ coin: base });
      if (!book || !book.levels) {
        throw new Error(`No order book returned for ${base} on Hyperliquid`);
      }
      const [rawBids, rawAsks] = book.levels;
      return {
        exchange,
        market: `${base}-PERP`,
        symbol: base,
        bids: rawBids.map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        asks: rawAsks.map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'binance': {
      const client = (clients.binance ??= new BinanceClient());
      const market = `${base}USDT`;
      const book = await client.getOrderBook({
        symbol: market,
        limit: Math.min(depth, 500),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bybit': {
      const client = (clients.bybit ??= new BybitClient());
      const market = `${base}USDT`;
      const res = await client.getOrderbook({
        category: 'spot',
        symbol: market,
        limit: Math.min(depth, 200),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.result.b),
        asks: parseTupleLevels(res.result.a),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'okx': {
      const client = (clients.okx ??= new OkxClient());
      const market = `${base}-USDT`;
      const books = await client.getOrderBook({
        instId: market,
        sz: String(Math.min(depth, 400)),
      });
      const first = books[0];
      if (!first) {
        throw new Error(`No order book returned for ${market} on OKX`);
      }
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(first.bids),
        asks: parseTupleLevels(first.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'bitget': {
      const client = (clients.bitget ??= new BitgetClient());
      const market = `${base}USDT`;
      const res = await client.getSpotOrderBookDepth({
        symbol: market,
        type: 'step0',
        limit: String(Math.min(depth, 150)),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids),
        asks: parseTupleLevels(res.data.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kucoin': {
      const client = (clients.kucoin ??= new KucoinSpotClient());
      const market = `${base}-USDT`;
      const res = await client.getOrderBookLevel100({ symbol: market });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids),
        asks: parseTupleLevels(res.data.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'gate': {
      const client = (clients.gate ??= new GateClient());
      const market = `${base}_USDT`;
      const book = await client.getSpotOrderBook({
        currency_pair: market,
        limit: Math.min(depth, 100),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'coinbase': {
      const client = (clients.coinbase ??= new CBAdvancedTradeClient());
      const market = `${base}-USD`;
      const res = await client.getPublicProductBook({
        product_id: market,
        limit: Math.min(depth, 200),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: res.pricebook.bids.map((l) => ({
          price: Number(l.price),
          size: Number(l.size),
        })),
        asks: res.pricebook.asks.map((l) => ({
          price: Number(l.price),
          size: Number(l.size),
        })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'kraken': {
      const client = (clients.kraken ??= new KrakenSpotClient());
      const krakenBase = base === 'BTC' ? 'XBT' : base;
      const market = `${krakenBase}USD`;
      const res = await client.getOrderBook({
        pair: market,
        count: Math.min(depth, 500),
      });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) {
        throw new Error(`No order book returned for ${market} on Kraken`);
      }
      const book = res.result[pairKey];
      return {
        exchange,
        market: pairKey,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case 'htx': {
      const client = (clients.htx ??= new HtxSpotClient());
      const market = `${base.toLowerCase()}usdt`;
      const res = await client.getMarketDepth({
        symbol: market,
        type: 'step0',
        depth: 20,
      });
      return {
        exchange,
        market: market.toUpperCase(),
        symbol: base,
        bids: parseTupleLevels(res.tick.bids),
        asks: parseTupleLevels(res.tick.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }
  }
}
