"use strict";
// Explicit, receipt-bound signing composition. This file never publishes.
const assert = require("node:assert/strict");
const path = require("node:path");
const { createConfig } = require("./scripts/retain-signed-native.cjs");
const stage = path.resolve(__dirname, "../../..");
const receiptFile = process.env.AMBLE_NATIVE_SPEECH_SIGNING_RECEIPT;
const receiptSha256 = process.env.AMBLE_NATIVE_SPEECH_SIGNING_RECEIPT_SHA256;
const evidence = process.env.AMBLE_NATIVE_SPEECH_SIGNING_EVIDENCE;
for (const [name, value] of [
  ["receipt", receiptFile],
  ["evidence", evidence],
])
  assert(
    typeof value === "string" && path.isAbsolute(value),
    "Native signing requires an explicit absolute " + name,
  );
assert(
  typeof receiptSha256 === "string" && /^[a-f0-9]{64}$/.test(receiptSha256),
  "Native signing requires the separately bound receipt SHA256",
);
module.exports = createConfig({
  stage,
  expectedApp: path.join(__dirname, "release/mac-arm64/Amble.app"),
  receiptFile,
  receiptSha256,
  evidence,
});
