// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import test from "node:test";
import assert from "node:assert/strict";

import { Cache } from "../cache.js";
import { MAX_SEARCH_INPUTS, parseCommaSeparatedQuery } from "./searchLimits.js";
import { aggregateMinerStats } from "./minersAggregation.js";
import { sanitizeBigInts } from "./sanitizeObject.js";

test("Cache.get does not cache empty arrays or null results (prevents future-block negative cache poisoning)", async () => {
  const cache = new Cache<any>(10);
  let calls = 0;

  const getBlocks = async (args: { heights: bigint[] }) => {
    calls += 1;
    // First call simulates querying a future block height before it is mined.
    if (calls === 1) {
      return [];
    }
    return [{ height: args.heights[0], mined: true }];
  };

  const beforeMined = await cache.get(getBlocks, { heights: [500001n] });
  assert.deepEqual(beforeMined, []);
  assert.equal(cache.cache.size, 0);

  const afterMined = await cache.get(getBlocks, { heights: [500001n] });
  assert.deepEqual(afterMined, [{ height: 500001n, mined: true }]);
  assert.equal(calls, 2);
  assert.equal(cache.cache.size, 1);

  // Subsequent call hits the cached mined block.
  const cached = await cache.get(getBlocks, { heights: [500001n] });
  assert.deepEqual(cached, [{ height: 500001n, mined: true }]);
  assert.equal(calls, 2);
});

test("Cache.get isolates keys across distinct functions with identical argument shapes", async () => {
  const cache = new Cache<any>(10);
  const fnA = async (args: { height: bigint }) => ({
    source: "A",
    height: args.height,
  });
  const fnB = async (args: { height: bigint }) => ({
    source: "B",
    height: args.height,
  });

  const resA = await cache.get(fnA, { height: 42n });
  const resB = await cache.get(fnB, { height: 42n });

  assert.deepEqual(resA, { source: "A", height: 42n });
  assert.deepEqual(resB, { source: "B", height: 42n });
});

test("parseCommaSeparatedQuery rejects non-string query arrays and enforces MAX_SEARCH_INPUTS", () => {
  const arrayRes = parseCommaSeparatedQuery(["1", "2"]);
  assert.equal(arrayRes.invalidType, true);
  assert.equal(arrayRes.tooMany, false);

  const withinLimit = Array.from(
    { length: MAX_SEARCH_INPUTS },
    (_, i) => `${i + 1}`,
  ).join(",");
  const okRes = parseCommaSeparatedQuery(withinLimit);
  assert.equal(okRes.invalidType, false);
  assert.equal(okRes.tooMany, false);
  assert.equal(okRes.values.length, MAX_SEARCH_INPUTS);

  const overLimit = Array.from(
    { length: MAX_SEARCH_INPUTS + 1 },
    (_, i) => `${i + 1}`,
  ).join(",");
  const badRes = parseCommaSeparatedQuery(overLimit);
  assert.equal(badRes.invalidType, false);
  assert.equal(badRes.tooMany, true);
});

test("aggregateMinerStats handles Object.prototype keys in coinbase_extras without throwing and retains miners at 0 minutes", () => {
  const now = 1_700_000_000;
  const maliciousBlocks = [
    {
      height: 100n,
      pow_algo: 0n,
      timestamp: BigInt(now), // time_since_last_block === 0 (must still be active!)
      coinbase_extras: ["x,__proto__,a,b,constructor,toString"],
    },
    {
      height: 101n,
      pow_algo: 1n,
      timestamp: BigInt(now - 60),
      coinbase_extras: ["x,constructor,a,b,valueOf,hasOwnProperty"],
    },
    {
      height: 102n,
      pow_algo: 0n,
      timestamp: BigInt(now),
      coinbase_extras: ["x,miner-zero-min,a,b,linux,1.0.0"],
    },
  ];

  const data = aggregateMinerStats(maliciousBlocks, now);
  assert.equal(Object.getPrototypeOf(data.unique_ids), null);
  assert.equal(Object.getPrototypeOf(data.os), null);
  assert.equal(Object.getPrototypeOf(data.versions), null);
  assert.equal(Object.getPrototypeOf(data.active_miners), null);

  assert.equal(data.unique_ids["__proto__"].randomx.count, 1);
  assert.equal(data.unique_ids["constructor"].sha.count, 1);
  assert.equal(
    data.unique_ids["miner-zero-min"].randomx.time_since_last_block,
    0,
  );
  assert.ok(
    Object.prototype.hasOwnProperty.call(data.active_miners, "miner-zero-min"),
    "miner with time_since_last_block === 0 must be included in active_miners",
  );
  assert.ok(
    Object.prototype.hasOwnProperty.call(data.active_miners, "__proto__"),
  );

  // Must also serialize safely through sanitizeBigInts without throwing
  const sanitized = sanitizeBigInts(data);
  assert.equal(sanitized.num_blocks, 3);
});
