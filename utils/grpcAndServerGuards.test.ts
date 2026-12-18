import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compareProtoDirectories } from "../bin/checkProtoDrift.js";
import {
  formatCodegenFailure,
  resolveCodegenScript,
} from "../bin/execGrpcGeneration.js";
import {
  collectAsyncIterable,
  handleGrpcResult,
  isAsyncIterable,
} from "./grpcHelpers.js";
import { normalizePort } from "./serverPort.js";

test("isAsyncIterable rejects primitives and nullish values", () => {
  assert.equal(isAsyncIterable(null), false);
  assert.equal(isAsyncIterable(undefined), false);
  assert.equal(isAsyncIterable("string-with-iterator"), false);
  assert.equal(isAsyncIterable(42), false);
});

test("collectAsyncIterable enforces maxItems cap and closes iterator via return()", async () => {
  let returned = false;
  const infiniteStream: AsyncIterable<number> = {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        async next() {
          i += 1;
          return { value: i, done: false };
        },
        async return() {
          returned = true;
          return { value: undefined, done: true };
        },
      };
    },
  };

  await assert.rejects(
    () => collectAsyncIterable(infiniteStream, 5),
    (err: unknown) =>
      err instanceof RangeError &&
      err.message.includes("exceeded maximum buffered item limit (5)"),
  );
  assert.equal(
    returned,
    true,
    "collectAsyncIterable must close the underlying gRPC stream iterator when capping",
  );
});

test("collectAsyncIterable rejects negative or non-integer maxItems", async () => {
  async function* gen(): AsyncGenerator<number> {
    yield 1;
  }
  await assert.rejects(() => collectAsyncIterable(gen(), -1), RangeError);
  await assert.rejects(() => collectAsyncIterable(gen(), 1.5), RangeError);
});

test("handleGrpcResult resolves both Promise<T> and Promise<AsyncIterable<T>>", async () => {
  async function* stream(): AsyncGenerator<string> {
    yield "block-a";
    yield "block-b";
  }

  assert.deepEqual(await handleGrpcResult(stream()), ["block-a", "block-b"]);
  assert.deepEqual(await handleGrpcResult(Promise.resolve(stream())), [
    "block-a",
    "block-b",
  ]);
  assert.equal(await handleGrpcResult(Promise.resolve("tip-ok")), "tip-ok");
});

test("normalizePort validates TCP port bounds, rejects malformed numbers, and preserves named pipes", () => {
  assert.equal(normalizePort("4000"), 4000);
  assert.equal(normalizePort("0"), 0);
  assert.equal(normalizePort("65535"), 65535);
  assert.equal(normalizePort("65536"), false);
  assert.equal(normalizePort("99999"), false);
  assert.equal(normalizePort("-1"), false);
  assert.equal(normalizePort("4000.5"), false);
  assert.equal(normalizePort(""), false);
  assert.equal(normalizePort("   "), false);
  assert.equal(
    normalizePort("\\\\.\\pipe\\tari-explorer"),
    "\\\\.\\pipe\\tari-explorer",
  );
});

test("compareProtoDirectories rejects empty upstream, non-regular entries, and detects drift", async () => {
  const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "proto-test-"));
  const localDir = path.join(root, "local");
  const upstreamDir = path.join(root, "upstream");
  await fs.promises.mkdir(localDir);
  await fs.promises.mkdir(upstreamDir);

  try {
    // 1. Empty upstream list must never pass silently
    assert.deepEqual(await compareProtoDirectories(localDir, upstreamDir, []), [
      "upstream archive returned 0 .proto files",
    ]);

    // 2. Directory disguised as *.proto is flagged as non-regular rather than throwing EISDIR
    await fs.promises.mkdir(path.join(localDir, "fake.proto"));
    await fs.promises.writeFile(
      path.join(upstreamDir, "types.proto"),
      'syntax = "proto3";\n',
    );
    await fs.promises.writeFile(
      path.join(localDir, "types.proto"),
      'syntax = "proto3";\n',
    );

    const dirProblems = await compareProtoDirectories(localDir, upstreamDir, [
      "types.proto",
    ]);
    assert.ok(
      dirProblems.includes("non-regular local proto entry: fake.proto"),
    );

    await fs.promises.rm(path.join(localDir, "fake.proto"), {
      recursive: true,
      force: true,
    });

    // 3. Matching regular proto files pass cleanly
    assert.deepEqual(
      await compareProtoDirectories(localDir, upstreamDir, ["types.proto"]),
      [],
    );

    // 4. Unsafe path traversal filename in upstream list is rejected
    const unsafeProblems = await compareProtoDirectories(
      localDir,
      upstreamDir,
      ["../evil.proto"],
    );
    assert.ok(
      unsafeProblems.includes("unsafe upstream proto filename: ../evil.proto"),
    );
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});

test("resolveCodegenScript and formatCodegenFailure report platform and signal diagnostics", () => {
  assert.equal(resolveCodegenScript("win32"), "grpc:generate:win");
  assert.equal(resolveCodegenScript("linux"), "grpc:generate:unix");
  assert.equal(
    formatCodegenFailure("grpc:generate:unix", null, "SIGKILL"),
    "gRPC code generation failed (grpc:generate:unix terminated by signal SIGKILL)",
  );
  assert.equal(
    formatCodegenFailure("grpc:generate:win", 2, null),
    "gRPC code generation failed (grpc:generate:win exited 2)",
  );
});
