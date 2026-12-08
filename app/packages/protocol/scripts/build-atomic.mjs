import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nodeModules = path.join(packageRoot, "node_modules");
const liveDist = path.join(packageRoot, "dist");
const require = createRequire(import.meta.url);
const tsc = require.resolve("typescript/bin/tsc");

function assertOwnedBuildPath(target) {
  const absolute = path.resolve(target);
  if (absolute !== liveDist && !absolute.startsWith(`${nodeModules}${path.sep}`)) {
    throw new Error("Protocol build path escaped its package");
  }
  return absolute;
}

async function run(script, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: packageRoot,
      stdio: "inherit",
      shell: false,
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${path.basename(script)} failed (${signal ?? code})`));
    });
  });
}

async function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      if (attempt >= 12 || !["EPERM", "EBUSY", "EACCES"].includes(error?.code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150 + attempt * 75));
    }
  }
}

function assertDistFile(target) {
  const absolute = path.resolve(target);
  if (!absolute.startsWith(`${liveDist}${path.sep}`)) {
    throw new Error("Protocol output escaped dist");
  }
  return absolute;
}

async function filesUnder(root, prefix = "") {
  const files = [];
  for (const entry of await fs.readdir(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("Protocol output contains a link");
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory())
      files.push(...(await filesUnder(path.join(root, entry.name), relative)));
    else if (entry.isFile()) files.push(relative);
    else throw new Error("Protocol output contains an unexpected entry");
  }
  return files;
}

async function overlayVerifiedFiles(from, to, files) {
  for (const relative of files) {
    const destination = assertDistFile(path.join(to, relative));
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const temporary = assertDistFile(`${destination}.staged-${randomUUID()}`);
    try {
      await fs.copyFile(path.join(from, relative), temporary);
      await renameWithRetry(temporary, destination);
    } finally {
      await fs.rm(temporary, { force: true });
    }
  }
}

async function publishOnLockedWindowsDist(stagedDist, backupDist) {
  const stagedFiles = await filesUnder(stagedDist);
  const liveFiles = await filesUnder(liveDist);
  // Publish the new compiled validator before the new schema. Its import guard
  // validates through the currently installed Zod schema until both match.
  stagedFiles.sort((a, b) => {
    const rank = (file) =>
      file === path.join("generated", "validation", "ws-outbound.aot.js")
        ? 0
        : file === "messages.js"
          ? 2
          : 1;
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  await fs.cp(liveDist, backupDist, { recursive: true, force: false, errorOnExist: true });
  try {
    await overlayVerifiedFiles(stagedDist, liveDist, stagedFiles);
    await run(path.join(packageRoot, "scripts/check-validation-aot.mjs"), [liveDist]);
    const stagedNames = new Set(stagedFiles);
    for (const relative of liveFiles) {
      if (!stagedNames.has(relative)) await fs.rm(assertDistFile(path.join(liveDist, relative)));
    }
  } catch (error) {
    try {
      await overlayVerifiedFiles(backupDist, liveDist, liveFiles);
      const originalNames = new Set(liveFiles);
      for (const relative of stagedFiles) {
        if (!originalNames.has(relative))
          await fs.rm(assertDistFile(path.join(liveDist, relative)), { force: true });
      }
      await fs.rm(assertOwnedBuildPath(backupDist), { recursive: true, force: true });
    } catch (rollbackError) {
      const failure = new Error("Protocol output promotion and rollback failed", {
        cause: rollbackError,
      });
      failure.errors = [error, rollbackError];
      throw failure;
    }
    throw error;
  }
}

await fs.mkdir(nodeModules, { recursive: true });
const stagedDist = assertOwnedBuildPath(
  await fs.mkdtemp(path.join(nodeModules, ".protocol-dist-")),
);
const backupDist = assertOwnedBuildPath(
  path.join(nodeModules, `.protocol-dist-backup-${randomUUID()}`),
);
let liveMoved = false;
let stagedMoved = false;
try {
  await run(path.join(packageRoot, "scripts/generate-validation-aot.mjs"), []);
  await run(tsc, ["-p", "tsconfig.json", "--incremental", "false", "--outDir", stagedDist]);
  await run(path.join(packageRoot, "scripts/check-validation-aot.mjs"), [stagedDist]);
  await run(path.join(packageRoot, "scripts/check-validation-fallback.mjs"), [stagedDist]);

  try {
    await renameWithRetry(liveDist, backupDist);
    liveMoved = true;
  } catch (error) {
    if (error?.code === "ENOENT") {
      // A fresh checkout has no output to replace.
    } else if (process.platform === "win32" && ["EPERM", "EBUSY", "EACCES"].includes(error?.code)) {
      await publishOnLockedWindowsDist(stagedDist, backupDist);
      liveMoved = true;
      stagedMoved = true;
    } else {
      throw error;
    }
  }
  if (!stagedMoved) {
    try {
      await renameWithRetry(stagedDist, liveDist);
      stagedMoved = true;
    } catch (error) {
      if (liveMoved) await renameWithRetry(backupDist, liveDist);
      liveMoved = false;
      throw error;
    }
  }
} finally {
  // The Windows per-file fallback retains the staged directory for the build's
  // duration; a successful whole-directory rename does not.
  await fs.rm(assertOwnedBuildPath(stagedDist), { recursive: true, force: true });
  if (liveMoved && stagedMoved) {
    await fs.rm(assertOwnedBuildPath(backupDist), { recursive: true, force: true });
  }
}
