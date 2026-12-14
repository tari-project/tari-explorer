// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

export const MAX_SEARCH_INPUTS = 20;

export interface ParsedSearchQuery {
  values: string[];
  invalidType: boolean;
  tooMany: boolean;
}

/**
 * Safely parses a comma-separated query parameter while rejecting non-string
 * Express query values (e.g. repeated `?param=a&param=b` arrays) and enforcing
 * an upper bound on the number of unique items to prevent gRPC amplification
 * and LRU cache thrashing.
 */
export function parseCommaSeparatedQuery(
  raw: unknown,
  maxItems: number = MAX_SEARCH_INPUTS,
): ParsedSearchQuery {
  if (raw === undefined || raw === null) {
    return { values: [], invalidType: false, tooMany: false };
  }
  if (typeof raw !== "string") {
    return { values: [], invalidType: true, tooMany: false };
  }

  const values = Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item !== ""),
    ),
  );

  return {
    values,
    invalidType: false,
    tooMany: values.length > maxItems,
  };
}
