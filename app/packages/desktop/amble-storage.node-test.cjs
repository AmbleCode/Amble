const assert = require("node:assert/strict");
const test = require("node:test");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, existsSync, realpathSync, rmSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const electron = require("electron");

test("real Electron keeps the staged profile and browser session isolated", () => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), "amble-electron-storage-")));
  try {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    for (const mode of ["write", "read"]) {
      const result = spawnSync(
        electron,
        [path.join(__dirname, "e2e/amble-storage.electron.cjs"), root, mode],
        {
          cwd: root,
          env,
          encoding: "utf8",
          windowsHide: true,
          timeout: 60000,
        },
      );
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /AMBLE_STORAGE_PROBE_PASSED/);
    }
    assert.equal(existsSync(path.join(root, "Amble Foundation")), true);
    assert.equal(existsSync(path.join(root, "Amble")), false);
    assert.equal(existsSync(path.join(root, "Amble")), false);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
});
