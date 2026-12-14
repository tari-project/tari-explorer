// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

/**
 * Aggregates per-miner statistics over the recent difficulty window using
 * null-prototype maps so arbitrary on-chain `coinbase_extras` strings
 * (such as "__proto__", "constructor", or "toString") cannot collide with
 * Object.prototype properties and crash `/miners`.
 */
export function aggregateMinerStats(
  lastDifficulties: any[],
  now: number = Math.floor(Date.now() / 1000),
) {
  const data: any = {
    num_blocks: lastDifficulties.length,
    difficulties: lastDifficulties,
    extras: [],
    unique_ids: Object.create(null),
    os: Object.create(null),
    versions: Object.create(null),
    now,
  };

  for (let i = 0; i < lastDifficulties.length; i++) {
    const extra = lastDifficulties[i].coinbase_extras.join("|");
    const split = extra.split(",");

    const firstCoinbaseExtra =
      lastDifficulties[i]?.coinbase_extras[0]?.toString() || "";
    let unique_id =
      firstCoinbaseExtra === "" ? "Non-universe miner" : firstCoinbaseExtra;
    let os = "Non-universe miner";
    let version = "Non-universe miner";

    if (split.length >= 6) {
      unique_id = split[1];
      os = split[4];
      version = split[5];
    }

    if (!Object.prototype.hasOwnProperty.call(data.unique_ids, unique_id)) {
      data.unique_ids[unique_id] = {
        sha: {
          count: 0,
          version: version,
          os: os,
          last_block_time: 0,
          time_since_last_block: null,
          recent_blocks: 0,
        },
        randomx: {
          count: 0,
          version: version,
          os: os,
          last_block_time: 0,
          time_since_last_block: null,
          recent_blocks: 0,
        },
      };
    }

    const algoKey = lastDifficulties[i].pow_algo === 0n ? "randomx" : "sha";
    const algoStats = data.unique_ids[unique_id][algoKey];
    algoStats.count += 1;
    algoStats.version = version;
    algoStats.last_block_time = lastDifficulties[i].timestamp;
    algoStats.time_since_last_block = Math.ceil(
      (data.now - Number(lastDifficulties[i].timestamp)) / 60,
    );

    if (algoStats.time_since_last_block < 120) {
      algoStats.recent_blocks += 1;
    }

    if (!Object.prototype.hasOwnProperty.call(data.os, os)) {
      data.os[os] = 0;
    }
    data.os[os] += 1;
    if (!Object.prototype.hasOwnProperty.call(data.versions, version)) {
      data.versions[version] = 0;
    }
    data.versions[version] += 1;

    data.extras.push({
      height: lastDifficulties[i].height,
      extra: extra,
      unique_id,
      os,
      version,
    });
  }

  data.active_miners = Object.create(null);
  for (const unique_id of Object.keys(data.unique_ids)) {
    const miner = data.unique_ids[unique_id];
    if (
      (miner.sha.time_since_last_block ?? 1000) < 120 ||
      (miner.randomx.time_since_last_block ?? 1000) < 120
    ) {
      data.active_miners[unique_id] = miner;
    }
  }

  return data;
}
