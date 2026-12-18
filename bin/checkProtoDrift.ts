// Copyright 2025 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

// Verifies the vendored .proto files still match the pinned upstream commit.
// Exits non-zero on any difference. Run in CI so a hand-edited or stale
// snapshot cannot reach a build.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadProtos, readPin } from "./protoPin.js";

function isSafeProtoFilename(name: string): boolean {
  return (
    name.endsWith(".proto") &&
    path.basename(name) === name &&
    !name.includes("/") &&
    !name.includes("\\") &&
    name !== ".." &&
    name !== "."
  );
}

export async function compareProtoDirectories(
  protoPath: string,
  upstreamDir: string,
  upstreamNames: string[],
): Promise<string[]> {
  if (upstreamNames.length === 0) {
    return ["upstream archive returned 0 .proto files"];
  }

  const entries = await fs.promises.readdir(protoPath, { withFileTypes: true });
  const vendored: string[] = [];
  const problems: string[] = [];

  for (const entry of entries) {
    if (!entry.name.endsWith(".proto")) {
      continue;
    }
    const fullPath = path.join(protoPath, entry.name);
    const stat = await fs.promises.lstat(fullPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      problems.push(`non-regular local proto entry: ${entry.name}`);
      continue;
    }
    vendored.push(entry.name);
  }
  vendored.sort();

  const sortedUpstream = [...upstreamNames].sort();
  for (const name of sortedUpstream) {
    if (!isSafeProtoFilename(name)) {
      problems.push(`unsafe upstream proto filename: ${name}`);
      continue;
    }
    if (!vendored.includes(name)) {
      problems.push(`missing locally: ${name}`);
      continue;
    }
    const upstreamFile = path.join(upstreamDir, name);
    const upstreamStat = await fs.promises.lstat(upstreamFile);
    if (upstreamStat.isSymbolicLink() || !upstreamStat.isFile()) {
      problems.push(`non-regular upstream proto entry: ${name}`);
      continue;
    }
    const [a, b] = await Promise.all([
      fs.promises.readFile(path.join(protoPath, name)),
      fs.promises.readFile(upstreamFile),
    ]);
    if (!a.equals(b)) {
      problems.push(`differs from upstream: ${name}`);
    }
  }

  for (const name of vendored) {
    if (!sortedUpstream.includes(name)) {
      problems.push(`not present upstream: ${name}`);
    }
  }

  return problems;
}

async function main() {
  const pin = readPin();
  const tmpDir = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "tari-proto-"),
  );

  try {
    console.log(`Checking ${pin.protoPath} against ${pin.tag} (${pin.sha})`);
    const upstream = await downloadProtos(pin, pin.sha, tmpDir);
    const problems = await compareProtoDirectories(
      pin.protoPath,
      tmpDir,
      upstream,
    );

    if (problems.length > 0) {
      console.error(
        `\nVendored protos do not match ${pin.repo}@${pin.tag} (${pin.sha}):`,
      );
      for (const p of problems) {
        console.error(`  - ${p}`);
      }
      console.error(
        "\nRun `npm run proto:refresh` to restore the pinned snapshot,",
      );
      console.error(
        "or `npm run proto:refresh -- <ref>` to move the pin to a new release.",
      );
      process.exit(1);
    }

    console.log(`OK: ${upstream.length} proto files match the pin.`);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  main().catch((err) => {
    console.error("Error:", (err as Error).message);
    process.exit(1);
  });
}
