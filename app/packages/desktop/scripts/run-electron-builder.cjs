#!/usr/bin/env node
// Runs electron-builder and retries when Windows fails to rename `win-unpacked.tmp`.
//
// On Windows, real-time antivirus scanning can hold the freshly extracted Electron
// files, so electron-builder's rename `win-unpacked.tmp` -> `win-unpacked` fails with
// EPERM. The scan finishes within seconds and a later attempt succeeds. This wrapper
// only retries that exact failure; every other failure, and every argument, passes
// through unchanged. It never touches antivirus settings, signing or artifact names.
const { spawn } = require("node:child_process");
const { rmSync } = require("node:fs");
const path = require("node:path");

const DESKTOP_ROOT = path.resolve(__dirname, "..");
const DEFAULT_ATTEMPTS = 4;
const DEFAULT_DELAY_MS = 8000;

function isUnpackedRenameFailure(output) {
  return /EPERM[^\r\n]*rename[^\r\n]*win-unpacked\.tmp/i.test(output);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Resolves { code, output } for one attempt; output is a tail of stdout+stderr, which
// is also streamed to the console as it arrives.
function runOnce(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      shell: process.platform === "win32",
      stdio: ["inherit", "pipe", "pipe"],
    });
    let output = "";
    const keep = (chunk) => {
      output = (output + chunk.toString()).slice(-20000);
    };
    child.stdout.on("data", (chunk) => {
      keep(chunk);
      process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      keep(chunk);
      process.stderr.write(chunk);
    });
    child.on("error", (error) => resolve({ code: 1, output: String(error) }));
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

async function runWithRetry(run, options) {
  const attempts = options.attempts;
  let result;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    result = await run(attempt);
    if (result.code === 0) return result;
    if (!isUnpackedRenameFailure(result.output)) return result;
    if (attempt === attempts) break;
    options.log(
      `electron-builder could not rename win-unpacked.tmp (antivirus is likely scanning the ` +
        `extracted files). Retrying in ${Math.round(options.delayMs / 1000)}s ` +
        `(attempt ${attempt + 1} of ${attempts}).`,
    );
    options.cleanup();
    await options.sleep(options.delayMs);
  }
  options.log(
    `electron-builder failed ${attempts} times renaming win-unpacked.tmp. Wait for the scan ` +
      `to finish and run the build again; do not disable antivirus protection.`,
  );
  return result;
}

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

// Removes the half-finished staging directory so the next attempt starts clean.
function cleanStaging(outputDir) {
  for (const name of ["win-unpacked.tmp"]) {
    try {
      rmSync(path.join(outputDir, name), { recursive: true, force: true });
    } catch {
      // Still locked by the scanner; electron-builder clears it on the next run.
    }
  }
}

// The staging folder lives in the output directory the caller selected, so a run with
// --config.directories.output=<dir> must clean that folder, not the default one.
function resolveOutputDir(argv) {
  const prefix = "--config.directories.output=";
  const flag = argv.find((arg) => arg.startsWith(prefix));
  const configured = flag ? flag.slice(prefix.length) : "release";
  return path.resolve(DESKTOP_ROOT, configured);
}

async function main(argv) {
  const outputDir = resolveOutputDir(argv);
  const result = await runWithRetry(
    () => runOnce("electron-builder", argv, { cwd: DESKTOP_ROOT, env: process.env }),
    {
      attempts: Math.max(1, positiveInt(process.env.AMBLE_BUILDER_ATTEMPTS, DEFAULT_ATTEMPTS)),
      delayMs: positiveInt(process.env.AMBLE_BUILDER_RETRY_DELAY_MS, DEFAULT_DELAY_MS),
      sleep,
      log: (message) => console.error(`[run-electron-builder] ${message}`),
      cleanup: () => cleanStaging(outputDir),
    },
  );
  return result.code;
}

module.exports = { isUnpackedRenameFailure, resolveOutputDir, runWithRetry };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
