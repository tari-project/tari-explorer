import { handleGrpcResult } from "./utils/grpcHelpers.js";
import JSONbig from "json-bigint";

const jsonBig = JSONbig({ useNativeBigInt: true });

const DEFAULT_CACHE_SIZE = 1000;

export class Cache<T> {
  limit: number;
  cache: Map<string, T>;
  private funcIds: WeakMap<(...args: any[]) => any, number>;
  private nextFuncId: number;

  constructor(limit: number) {
    // A non-numeric or non-positive limit would silently disable eviction --
    // every `size >= NaN` comparison is false -- so fall back to the default.
    this.limit =
      Number.isFinite(limit) && limit > 0
        ? Math.floor(limit)
        : DEFAULT_CACHE_SIZE;
    this.cache = new Map();
    this.funcIds = new WeakMap();
    this.nextFuncId = 1;
  }

  private getFuncId(func: (...args: any[]) => any): number {
    let id = this.funcIds.get(func);
    if (id === undefined) {
      id = this.nextFuncId++;
      this.funcIds.set(func, id);
    }
    return id;
  }

  set(key: string, value: T) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    while (this.cache.size >= this.limit) {
      const firstItemKey = this.cache.keys().next().value;
      if (firstItemKey === undefined) break;
      this.cache.delete(firstItemKey);
    }
    this.cache.set(key, value);
  }

  async get(
    func: (args: any) => Promise<T> | AsyncIterable<T>,
    args: any,
  ): Promise<T | T[]> {
    const cache_key = `${this.getFuncId(func)}:${jsonBig.stringify(args)}`;
    if (this.cache.has(cache_key)) {
      const temp = this.cache.get(cache_key)!;
      this.cache.delete(cache_key);
      this.cache.set(cache_key, temp);
      return temp;
    }

    const result = await handleGrpcResult(func(args));
    // Never cache absent/empty results (e.g. queries for future block heights),
    // otherwise an unauthenticated caller can poison the cache permanently for
    // upcoming blocks and break tip/homepage refreshes until server restart.
    if (
      result !== null &&
      result !== undefined &&
      (!Array.isArray(result) || result.length > 0)
    ) {
      this.set(cache_key, result as any);
    }
    return result;
  }
}

const cache = new Cache<any>(
  +(process.env.TARI_EXPLORER_BLOCK_CACHE_SIZE || DEFAULT_CACHE_SIZE),
);
export default cache;
