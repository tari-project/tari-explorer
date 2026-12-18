// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import hbs from "hbs";

import { hex, script } from "../script.js";
import {
  formatPercentBar,
  normalizeHttpErrorStatus,
  renderAsciiChart,
  replaceDirectoryAtomically,
  transformNumberToFormat,
} from "./viewHelpers.js";

test("views/error.hbs renders string error payloads instead of a blank page", () => {
  const src = fs.readFileSync(path.resolve("views/error.hbs"), "utf8");
  const template = hbs.handlebars.compile(src);

  const fromStringError = template({ error: "Block not found" });
  assert.match(fromStringError, /<h1>Block not found<\/h1>/);

  const fromMessageAndError = template({
    message: "Internal failure",
    error: { status: 500, stack: "Error: boom" },
  });
  assert.match(fromMessageAndError, /<h1>Internal failure<\/h1>/);
  assert.match(fromMessageAndError, /<h2>500<\/h2>/);
  assert.match(fromMessageAndError, /<pre>Error: boom<\/pre>/);
});

test("partials/TransactionOutput.hbs hex-encodes covenant and TransactionInput.hbs renders unescaped script", () => {
  const hb = hbs.create().handlebars;
  hb.registerHelper("hex", hex);
  hb.registerHelper("script", script);
  hb.registerPartial("OutputFeatures", "<span>features</span>");
  hb.registerPartial("ComSignature", "<span>sig</span>");

  const outTpl = hb.compile(
    fs.readFileSync(path.resolve("partials/TransactionOutput.hbs"), "utf8"),
  );
  const outHtml = outTpl({
    features: {},
    commitment: Buffer.from([0xaa]),
    hash: Buffer.from([0xbb]),
    script: Buffer.from([0x73]), // OP_NOP
    sender_offset_public_key: Buffer.from([0xcc]),
    metadata_signature: {},
    covenant: Buffer.from([0xde, 0xad, 0xbe, 0xef]),
    version: 1,
    payment_reference: Buffer.from([0x11]),
    encrypted_data: Buffer.from([0x22]),
  });
  assert.match(outHtml, /<dt>Covenant<\/dt><dd>deadbeef<\/dd>/);

  const inTpl = hb.compile(
    fs.readFileSync(path.resolve("partials/TransactionInput.hbs"), "utf8"),
  );
  const inHtml = inTpl({
    features: {},
    commitment: Buffer.from([0xaa]),
    hash: Buffer.from([0xbb]),
    script: Buffer.from([0x73, 0x73]), // produces "<br/>" between opcodes
    input_data: Buffer.from([0x01]),
    script_signature: {},
    sender_offset_public_key: Buffer.from([0xcc]),
    output_hash: Buffer.from([0xdd]),
    covenant: Buffer.from([0xca, 0xfe]),
    version: 1,
    encrypted_value: Buffer.from([0x33]),
  });
  assert.ok(
    !inHtml.includes("&lt;br/&gt;"),
    "script helper output must not be HTML-escaped",
  );
  assert.ok(
    inHtml.includes("<br/>"),
    "script helper output should contain raw <br/> breaks",
  );
});

test("views/blocks.hbs and views/search_by_hash_or_height.hbs have balanced heading and table tags", () => {
  const blocksSrc = fs.readFileSync(path.resolve("views/blocks.hbs"), "utf8");
  assert.ok(
    !blocksSrc.includes("</h4>"),
    "blocks.hbs should not close <h3> with </h4>",
  );

  const searchSrc = fs.readFileSync(
    path.resolve("views/search_by_hash_or_height.hbs"),
    "utf8",
  );
  const openTables = (searchSrc.match(/<table>/g) || []).length;
  const closeTables = (searchSrc.match(/<\/table>/g) || []).length;
  assert.equal(openTables, closeTables);
});

test("view helpers handle tiny scientific-notation percentages, zero decimals, invalid chart data, and invalid HTTP statuses", () => {
  // Previously parseInt((1e-7).toString()) returned 1%
  assert.equal(formatPercentBar(1, 1e10, 0, 0), ".......... 0% ");
  assert.equal(formatPercentBar(0, 0, 0, 0), ".......... 0% ");

  // Previously `if (toFixedDecimal && ...)` skipped toFixedDecimal === 0
  assert.equal(transformNumberToFormat(1499, 0), "1");
  assert.equal(transformNumberToFormat(1501, 0), "2");

  // Defensive chart helper
  assert.equal(renderAsciiChart(undefined, 10, true, "H/s"), "**No data**");
  assert.equal(renderAsciiChart([], 10, true, "H/s"), "**No data**");
  assert.equal(
    renderAsciiChart([1, Number.NaN, 3], 10, true, "H/s"),
    "**No data**",
  );

  // Defensive HTTP status normalization
  assert.equal(normalizeHttpErrorStatus(404), 404);
  assert.equal(normalizeHttpErrorStatus(999), 500);
  assert.equal(normalizeHttpErrorStatus("bad"), 500);
  assert.equal(normalizeHttpErrorStatus(undefined), 500);
});

test("replaceDirectoryAtomically preserves existing directory when download fails and swaps cleanly on success", async () => {
  const root = await fs.promises.mkdtemp(
    path.join(os.tmpdir(), "tari-explorer-atomic-"),
  );
  const target = path.join(root, "protos");
  try {
    await fs.promises.mkdir(target, { recursive: true });
    await fs.promises.writeFile(path.join(target, "old.proto"), "v1");

    await assert.rejects(
      replaceDirectoryAtomically(target, async (staging) => {
        await fs.promises.writeFile(path.join(staging, "partial.proto"), "x");
        throw new Error("simulated GitHub 403 rate limit");
      }),
      /simulated GitHub 403/,
    );

    // Existing files must remain intact on failure
    assert.equal(
      await fs.promises.readFile(path.join(target, "old.proto"), "utf8"),
      "v1",
    );

    // Successful download replaces atomically
    await replaceDirectoryAtomically(target, async (staging) => {
      await fs.promises.writeFile(path.join(staging, "new.proto"), "v2");
      return ["new.proto"];
    });

    const files = await fs.promises.readdir(target);
    assert.deepEqual(files, ["new.proto"]);
    assert.equal(
      await fs.promises.readFile(path.join(target, "new.proto"), "utf8"),
      "v2",
    );
  } finally {
    await fs.promises.rm(root, { recursive: true, force: true });
  }
});
