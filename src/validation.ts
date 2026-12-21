import { ALL_EXCHANGES, type ExchangeId } from './types.js';

const EXCHANGE_SET = new Set<string>(ALL_EXCHANGES);
const BASE_SYMBOL_PATTERN = /^[A-Z0-9]{2,15}$/;

export const DEFAULT_DEPTH = 100;
export const DEFAULT_TIMEOUT_MS = 8_000;
export const MAX_DEPTH = 500;
export const MAX_TIMEOUT_MS = 60_000;

export function normalizeBaseSymbol(rawSymbol: string): string {
  const cleaned = rawSymbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, '');

  if (!BASE_SYMBOL_PATTERN.test(cleaned)) {
    throw new Error(
      `Invalid symbol "${rawSymbol}". Expected a base asset such as BTC, ETH, or SOL.`,
    );
  }
  return cleaned;
}

export function validateExchanges(exchanges?: readonly ExchangeId[]): ExchangeId[] {
  if (!exchanges || exchanges.length === 0) {
    return [...ALL_EXCHANGES];
  }
  const seen = new Set<ExchangeId>();
  const invalid: string[] = [];
  for (const raw of exchanges) {
    const id = String(raw).trim().toLowerCase();
    if (!EXCHANGE_SET.has(id)) {
      invalid.push(String(raw));
    } else {
      seen.add(id as ExchangeId);
    }
  }
  if (invalid.length > 0) {
    throw new Error(
      `Unknown exchange(s): ${invalid.join(', ')}. Supported: ${ALL_EXCHANGES.join(', ')}`,
    );
  }
  return [...seen];
}

export function validateNotionalUsd(notionalUsd: number): number {
  if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) {
    throw new Error(`Invalid notionalUsd value: ${notionalUsd}. Must be a positive number.`);
  }
  return notionalUsd;
}

export function validateDepth(depth?: number): number {
  if (depth === undefined) return DEFAULT_DEPTH;
  if (!Number.isFinite(depth) || depth < 1 || depth > MAX_DEPTH) {
    throw new Error(`Invalid depth value: ${depth}. Must be between 1 and ${MAX_DEPTH}.`);
  }
  return Math.floor(depth);
}

export function validateTimeoutMs(timeoutMs?: number): number {
  if (timeoutMs === undefined) return DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 250 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new Error(
      `Invalid timeoutMs value: ${timeoutMs}. Must be between 250 and ${MAX_TIMEOUT_MS}.`,
    );
  }
  return Math.floor(timeoutMs);
}
