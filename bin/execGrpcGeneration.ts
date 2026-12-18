// Copyright 2025 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

// Runs protoc for the current platform. The two npm scripts differ only in how
// the ts_proto plugin is referenced (Windows needs the .cmd shim).
//
// stdio is inherited and the exit status is propagated: a codegen failure must
// fail `npm run build` rather than leaving stale generated code in grpc-gen/.

import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type CodegenScript = "grpc:generate:win" | "grpc:generate:unix";
type PlatformName = ReturnType<typeof os.platform>;

export function resolveCodegenScript(
  platform: PlatformName = os.platform(),
): CodegenScript {
  return platform === "win32" ? "grpc:generate:win" : "grpc:generate:unix";
}

export function formatCodegenFailure(
  script: CodegenScript,
  status: number | null,
  signal: string | null,
): string {
  if (signal) {
    return `gRPC code generation failed (${script} terminated by signal ${signal})`;
  }
  return `gRPC code generation failed (${script} exited ${status ?? "unknown"})`;
}

function runCodegen(): void {
  const platform = os.platform();
  const script = resolveCodegenScript(platform);
  const npmBin = platform === "win32" ? "npm.cmd" : "npm";

  const result = spawnSync(npmBin, ["run", script], {
    stdio: "inherit",
    shell: platform === "win32",
  });

  if (result.error) {
    console.error(`Failed to run ${script}: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(formatCodegenFailure(script, result.status, result.signal));
    process.exit(result.status ?? 1);
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  runCodegen();
}
