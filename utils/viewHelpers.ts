// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import fs from "node:fs";
import path from "node:path";
import asciichart from "asciichart";

export function formatPercentBar(
  a: number,
  b: number,
  c: number,
  d: number,
): string {
  const total = a + b + c + d;
  if (!Number.isFinite(total) || total <= 0) return ".......... 0% ";
  const percent = Math.max(0, Math.min(100, (a / total) * 100));
  const barWidth = Math.round(percent / 10);
  const bar = "**********".slice(0, barWidth);
  const space = "..........".slice(0, 10 - barWidth);
  return bar + space + " " + Math.floor(percent) + "% ";
}

export const getAutoUnit = (value: number): string => {
  if (value >= 1e15) return "peta";
  if (value >= 1e12) return "tera";
  if (value >= 1e9) return "giga";
  if (value >= 1e6) return "mega";
  if (value >= 1e3) return "kilo";
  return "";
};

export function autoUnitLabel(value: number, entity: string): string {
  if (value >= 1e15) return "P" + entity;
  if (value >= 1e12) return "T" + entity;
  if (value >= 1e9) return "G" + entity;
  if (value >= 1e6) return "M" + entity;
  if (value >= 1e3) return "k" + entity;
  return entity;
}

export const transformValueToUnit = (
  value: number,
  unit: string,
  toFixedDecimal?: number,
): number => {
  if (value === null || value === undefined) {
    return 0;
  }

  let transformLength = (val: number) => val;

  if (typeof toFixedDecimal === "number" && Number.isFinite(toFixedDecimal)) {
    const toDecimalPoint = (val: number) => {
      const factor = Math.pow(10, toFixedDecimal);
      return Math.round(val * factor) / factor;
    };
    transformLength = toDecimalPoint;
  }

  switch (unit) {
    case "kilo":
      return transformLength(value / 1000);
    case "mega":
      return transformLength(value / 1000000);
    case "giga":
      return transformLength(value / 1000000000);
    case "tera":
      return transformLength(value / 1000000000000);
    case "peta":
      return transformLength(value / 1000000000000000);
    default:
      return transformLength(value);
  }
};

export const transformNumberToFormat = (
  value: number,
  toFixedDecimal?: number,
) => {
  if (value == null) {
    return value;
  }
  const unit = getAutoUnit(value);

  let formatting = (val: number) => val.toLocaleString("en-US");

  if (typeof toFixedDecimal === "number" && Number.isFinite(toFixedDecimal)) {
    formatting = (val: number) =>
      val.toFixed(toFixedDecimal).toLocaleLowerCase("en-US");
  }

  return formatting(transformValueToUnit(value, unit, toFixedDecimal));
};

const getPrefixOfUnit = (unit: string) => {
  switch (unit) {
    case "kilo":
      return "K";
    case "mega":
      return "M";
    case "giga":
      return "G";
    case "tera":
      return "T";
    case "peta":
      return "P";
    default:
      return "";
  }
};

export function renderAsciiChart(
  data: number[] | null | undefined,
  height: number,
  formatRange: boolean,
  entity: string,
): string {
  if (
    !Array.isArray(data) ||
    data.length === 0 ||
    data.some((v) => typeof v !== "number" || !Number.isFinite(v))
  ) {
    return "**No data**";
  }

  const maxValue = Math.max(...data);
  const unitStr = getAutoUnit(maxValue);
  const dataTransformed = data.map((v) => transformValueToUnit(v, unitStr, 4));
  const decimalPlaces = maxValue >= 1 ? 2 : 4;

  return asciichart.plot(dataTransformed, {
    height: height,
    format: formatRange
      ? (x: number) => {
          const valueStr =
            x.toFixed(decimalPlaces).toLocaleLowerCase("en-US") +
            ` ${getPrefixOfUnit(unitStr)}${entity}`;
          return valueStr.padStart(12, "  ");
        }
      : undefined,
  });
}

export function normalizeHttpErrorStatus(status: unknown): number {
  if (
    typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
  ) {
    return status;
  }
  return 500;
}

/**
 * Atomically replaces `targetDir` by staging files into a sibling temporary
 * directory first and swapping only after `populateDir` succeeds, so network
 * failures or rate-limits never leave the vendored `.proto` directory deleted.
 */
export async function replaceDirectoryAtomically<T>(
  targetDir: string,
  populateDir: (stagingDir: string) => Promise<T>,
): Promise<T> {
  const resolvedTarget = path.resolve(targetDir);
  const parentDir = path.dirname(resolvedTarget);
  const baseName = path.basename(resolvedTarget);
  await fs.promises.mkdir(parentDir, { recursive: true });

  const stagingDir = await fs.promises.mkdtemp(
    path.join(parentDir, `.${baseName}.tmp-`),
  );
  const backupDir = path.join(
    parentDir,
    `.${baseName}.bak-${process.pid}-${Date.now()}`,
  );

  let swappedBackup = false;
  try {
    const result = await populateDir(stagingDir);
    try {
      await fs.promises.access(resolvedTarget);
      await fs.promises.rename(resolvedTarget, backupDir);
      swappedBackup = true;
    } catch {
      // Target directory did not previously exist.
    }

    try {
      await fs.promises.rename(stagingDir, resolvedTarget);
    } catch (renameErr) {
      if (swappedBackup) {
        await fs.promises.rename(backupDir, resolvedTarget).catch(() => {});
      }
      throw renameErr;
    }

    if (swappedBackup) {
      await fs.promises.rm(backupDir, { recursive: true, force: true });
    }
    return result;
  } catch (err) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true });
    throw err;
  }
}
