// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import { test } from "node:test";
import assert from "node:assert/strict";
import { script } from "./script.js";

test("renders varint height operands and continues past them", () => {
  assert.equal(script([0x67, 0x00]), "CHECK_HEIGHT 0");
  assert.equal(script([0x67, 63, 0x73]), "CHECK_HEIGHT 63<br/>NOP");
  assert.equal(
    script([0x66, 0xe8, 0x07, 0x73]),
    "CHECK_HEIGHT_VERIFY 1000<br/>NOP",
  );
  assert.equal(
    script([0x67, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]),
    "CHECK_HEIGHT 18446744073709551615",
  );
});

test("renders zigzag PUSH_INT operands", () => {
  assert.equal(script([0x7d, 0x01]), "PUSH_INT -1");
  assert.equal(script([0x7d, 0x82, 0x04, 0x73]), "PUSH_INT 257<br/>NOP");
});

test("renders TO_RISTRETTO_POINT and aggregate multisig", () => {
  const key = Array(32).fill(0x11);
  const msg = Array(32).fill(0x22);
  assert.equal(
    script([0xb3, 0xb4, 1, 1, ...key, ...msg]),
    `TO_RISTRETTO_POINT<br/>CHECK_MULTI_SIG_VERIFY_AGGREGATE_PUB_KEY 1 1 [${"11".repeat(32)}] ${"22".repeat(32)}`,
  );
});

test("stops at a truncated operand", () => {
  assert.equal(script([0x73, 0x66, 0x80]), "NOP<br/>TRUNCATED");
  assert.equal(script([0x7d, 0xff]), "TRUNCATED");
  assert.equal(script([0x67, ...Array(10).fill(0x80), 0x01]), "TRUNCATED");
  assert.equal(script([0x7e, 1, 2, 3]), "TRUNCATED");
  assert.equal(script([0x65]), "TRUNCATED");
  // multisig claiming 255 keys with none present
  assert.equal(script([0xae, 1, 255, 0xaa]), "TRUNCATED");
  assert.equal(script([0xb4, 1, 1, ...Array(32).fill(0)]), "TRUNCATED");
});
