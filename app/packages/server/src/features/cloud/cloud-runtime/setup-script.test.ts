import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runSetupScriptOnce, runSetupScriptWithShell, setupScriptDigest } from "./setup-script.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

async function paths() {
  const directory = await createTempDir("amble-setup-", { cleanup: "manual" });
  return { root: directory, markerPath: path.join(directory, "setup.json") };
}
const ok = async () => ({ exitCode: 0, timedOut: false, output: "" });

describe("cloud setup script", () => {
  it("skips when there is no script", async () => {
    const run = vi.fn(ok);
    expect(await runSetupScriptOnce({ script: " ", ...(await paths()), env: {}, run })).toBe(
      "skipped",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("runs once per distinct script and records its digest", async () => {
    const p = await paths();
    const run = vi.fn(ok);
    expect(await runSetupScriptOnce({ script: "npm ci", ...p, env: { A: "1" }, run })).toBe("ran");
    expect(JSON.parse(await readFile(p.markerPath, "utf8"))).toEqual({
      digest: setupScriptDigest("npm ci"),
    });
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ script: "npm ci", cwd: p.root, env: { A: "1" } }),
    );
    expect(await runSetupScriptOnce({ script: "npm ci", ...p, env: {}, run })).toBe("skipped");
    expect(await runSetupScriptOnce({ script: "npm ci && build", ...p, env: {}, run })).toBe("ran");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("fails closed without a marker so the next start retries", async () => {
    const p = await paths();
    const failing = async () => ({ exitCode: 1, timedOut: false, output: "boom" });
    await expect(
      runSetupScriptOnce({ script: "false", ...p, env: {}, run: failing }),
    ).rejects.toThrow("CLOUD_RUNTIME_SETUP_FAILED");
    await expect(readFile(p.markerPath, "utf8")).rejects.toThrow();
    const timedOut = async () => ({ exitCode: null, timedOut: true, output: "" });
    await expect(
      runSetupScriptOnce({ script: "sleep 9", ...p, env: {}, run: timedOut }),
    ).rejects.toThrow("CLOUD_RUNTIME_SETUP_TIMEOUT");
    expect(await runSetupScriptOnce({ script: "false", ...p, env: {}, run: ok })).toBe("ran");
  });

  it.skipIf(process.platform === "win32")(
    "runs a real shell in the project root with the computer's environment",
    async () => {
      const p = await paths();
      await runSetupScriptOnce({
        script: 'printf "%s" "$GREETING" > out.txt',
        ...p,
        env: { GREETING: "hello", PATH: process.env.PATH },
      });
      expect(await readFile(path.join(p.root, "out.txt"), "utf8")).toBe("hello");
      const failed = await runSetupScriptWithShell({
        script: "exit 3",
        cwd: p.root,
        env: {},
        timeoutMs: 5000,
      });
      expect(failed.exitCode).toBe(3);
      await writeFile(path.join(p.root, "x"), "");
    },
  );
});
