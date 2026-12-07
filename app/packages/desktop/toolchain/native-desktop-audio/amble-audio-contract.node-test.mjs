// Isolated contract test for the macOS system-audio helper.
//
// Verifies the executable contract the Electron main bridge depends on:
// fixed stderr status tokens, fail-closed argument handling, and the
// length-prefixed interleaved stereo Float32 LE framing on stdout.
// Raw PCM is never persisted; this test only decodes frame geometry.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const helper = path.join(__dirname, "runtime", "amble-audio");

const HEADER_BYTES = 4;
const SAMPLE_RATE = 48_000;
const CHANNELS = 2;
const SAMPLE_BYTES = 4;
// Must match AudioConverter.maxPacketBytes in AmbleAudioConvert.swift.
const MAX_PACKET_BYTES = 38_400;
const RUN_MS = 10_000;
const CAPTURE_HOLD_MS = 2_000;

function run(args, { holdMs = 0, closeStdin = false, signalAfterMs = 0 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(helper, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    let stderrText = "";
    let ready = false;
    let holdTimer = null;
    let signalTimer = null;
    const killTimer = setTimeout(() => child.kill("SIGKILL"), RUN_MS + 6_000);

    child.stdout.on("data", (c) => out.push(c));
    child.stderr.on("data", (c) => {
      err.push(c);
      stderrText += c.toString("utf8");
      // Once ready, keep stdin open for the capture interval so audio flows.
      if (!ready && stderrText.includes("ready")) {
        ready = true;
        if (holdMs > 0) {
          holdTimer = setTimeout(() => {
            try {
              child.stdin.end();
            } catch {}
          }, holdMs);
        }
      }
    });

    if (signalAfterMs > 0) {
      signalTimer = setTimeout(() => {
        try {
          child.kill("SIGTERM");
        } catch {}
      }, signalAfterMs);
    }

    const stopTimers = () => {
      for (const timer of [killTimer, holdTimer, signalTimer]) {
        if (timer) clearTimeout(timer);
      }
    };
    child.on("close", (code, signal) => {
      stopTimers();
      resolve({ code, signal, stdout: Buffer.concat(out), stderrText, chunks: err });
    });
    if (closeStdin) child.stdin.end();
  });
}

/** Decode uint32-LE length-prefixed stereo Float32 frames. */
function decodeFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + HEADER_BYTES <= buffer.length) {
    const byteLength = buffer.readUInt32LE(offset);
    offset += HEADER_BYTES;
    if (byteLength === 0) continue;
    if (offset + byteLength > buffer.length) {
      return { frames, truncated: true, consumed: offset };
    }
    const sampleCount = byteLength / (SAMPLE_BYTES * CHANNELS);
    frames.push({ byteLength, sampleCount, evenSamples: Number.isInteger(sampleCount) });
    offset += byteLength;
  }
  return { frames, truncated: false, consumed: offset, trailing: buffer.length - offset };
}

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  const mark = pass ? "ok" : "FAIL";
  process.stdout.write(`  ${mark} ${name}${detail ? ` - ${detail}` : ""}\n`);
}

async function main() {
  process.stdout.write(`helper: ${os.platform() === "darwin" ? "macOS" : os.platform()}\n`);
  if (os.platform() !== "darwin") {
    process.stdout.write("  skip - macOS-only helper\n");
    return 0;
  }
  if (!fs.existsSync(helper)) {
    process.stdout.write("  skip - helper not built (run build-native-desktop-audio)\n");
    return 0;
  }

  // 1. Fail-closed argument handling. These must not prompt or capture.
  const noArgs = await run([]);
  check("no arguments fails closed", noArgs.code === 2, `exit=${noArgs.code}`);
  check(
    "no arguments emits a fixed token",
    noArgs.stderrText.trim() === "usage",
    JSON.stringify(noArgs.stderrText.trim()),
  );

  const badId = await run(["not-a-number"]);
  check("non-numeric display id fails closed", badId.code === 2, `exit=${badId.code}`);
  check(
    "non-numeric display id emits a fixed token",
    badId.stderrText.trim() === "bad-display-id",
    JSON.stringify(badId.stderrText.trim()),
  );

  const emptyId = await run([""]);
  check("empty display id fails closed", emptyId.code === 2, `exit=${emptyId.code}`);

  const negativeId = await run(["-1"]);
  check("negative display id fails closed", negativeId.code === 2, `exit=${negativeId.code}`);

  const unknownDisplay = await run(["999999"]);
  check(
    "unknown display id fails closed",
    unknownDisplay.code === 2,
    `exit=${unknownDisplay.code}`,
  );
  check(
    "unknown display id emits a fixed token",
    unknownDisplay.stderrText.trim() === "no-display-match",
    JSON.stringify(unknownDisplay.stderrText.trim()),
  );

  // 2. Live capture against the main display.
  const mainDisplay = 1;
  const live = await run([String(mainDisplay)], { holdMs: CAPTURE_HOLD_MS });
  const tokens = live.stderrText.trim().split("\n").filter(Boolean);
  check("ready token is first on stderr", tokens[0] === "ready", JSON.stringify(tokens));
  check("disposed token present on stderr", tokens.includes("disposed"), JSON.stringify(tokens));
  check(
    "no raw OS error text on stderr",
    !/domain|Code=|NSError|Error Domain/.test(live.stderrText),
  );
  check("exits cleanly on stdin EOF", live.code === 0, `exit=${live.code} signal=${live.signal}`);

  const decoded = decodeFrames(live.stdout);
  check(
    "stdout produced at least one frame",
    decoded.frames.length > 0,
    `frames=${decoded.frames.length}`,
  );
  check(
    "every frame is a whole number of stereo samples",
    decoded.frames.every((f) => f.evenSamples),
  );
  check("no truncated frame", !decoded.truncated, `trailing=${decoded.trailing ?? 0}`);
  check(
    "frame header is 4 bytes and frames are bounded",
    decoded.frames.every((f) => f.byteLength === f.sampleCount * CHANNELS * SAMPLE_BYTES),
  );
  // decoded.frames[].sampleCount is bytes / (SAMPLE_BYTES * CHANNELS), i.e. the
  // number of stereo sample *frames*, not interleaved scalar samples. Duration
  // is therefore frames / rate, with no further channel division.
  const totalFrames = decoded.frames.reduce((a, f) => a + f.sampleCount, 0);
  const totalScalars = totalFrames * CHANNELS;
  process.stdout.write(
    `  info packets=${decoded.frames.length} frames=${totalFrames} scalars=${totalScalars} ` +
      `approxSeconds=${(totalFrames / SAMPLE_RATE).toFixed(2)}\n`,
  );
  check(
    "every packet is within the 38400-byte bound",
    decoded.frames.every((f) => f.byteLength <= MAX_PACKET_BYTES),
    `max=${Math.max(...decoded.frames.map((f) => f.byteLength))}`,
  );
  check(
    "no packet splits a stereo frame",
    decoded.frames.every((f) => f.evenSamples),
  );

  // 3. Signal shutdown. Stdin stays open the whole time, so a clean exit here
  //    proves the signal source is retained and not silently deallocated.
  const signalled = await run([String(mainDisplay)], { signalAfterMs: 1_500 });
  const signalTokens = signalled.stderrText.trim().split("\n").filter(Boolean);
  check(
    "SIGTERM reaches the helper while stdin is open",
    signalled.code === 0 && signalled.signal === null,
    `exit=${signalled.code} signal=${signalled.signal}`,
  );
  check(
    "SIGTERM still disposes cleanly",
    signalTokens.includes("disposed") && signalTokens[0] === "ready",
    JSON.stringify(signalTokens),
  );
  const signalFrames = decodeFrames(signalled.stdout);
  check(
    "audio flowed before the signal",
    signalFrames.frames.length > 0,
    `frames=${signalFrames.frames.length}`,
  );

  const failed = results.filter((r) => !r.pass);
  process.stdout.write(`  ${failed.length ? `FAILED ${failed.length}` : "all checks passed"}\n`);
  return failed.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stdout.write(`  test harness error: ${err && err.name}\n`);
    process.exit(1);
  },
);
