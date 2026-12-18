// Copyright 2026 The Tari Project
// SPDX-License-Identifier: BSD-3-Clause

import { test } from "node:test";
import assert from "node:assert/strict";
import { script } from "./script.js";

// 1000 as a little-endian u64
const HEIGHT_1000 = [0xe8, 0x03, 0, 0, 0, 0, 0, 0];

test("renders height opcodes and continues past them", () => {
  assert.equal(
    script([0x66, ...HEIGHT_1000, 0x67, ...HEIGHT_1000, 0x73]),
    "CHECK_HEIGHT_VERIFY 1000<br/>CHECK_HEIGHT 1000<br/>NOP",
  );
});

test("stops at a truncated operand", () => {
  assert.equal(script([0x73, 0x67, 0xe8, 0x03]), "NOP<br/>TRUNCATED");
  assert.equal(script([0x7e, 1, 2, 3]), "TRUNCATED");
  assert.equal(script([0x65]), "TRUNCATED");
  // multisig claiming 255 keys with none present
  assert.equal(script([0xae, 1, 255, 0xaa]), "TRUNCATED");
});
