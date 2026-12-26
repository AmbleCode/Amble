import { writeFile, access, chmod } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { findCliTools, locateCliTool } from "./find-tools.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

describe("CLI executable lookup", () => {
  it("locates an executable on PATH and by literal path without running it", async () => {
    const directory = await createTempDir("amble-cli-lookup-", { cleanup: "manual" });
    const previousPath = process.env.PATH;
    const marker = join(directory, "executed");
    const filename = join(
      directory,
      process.platform === "win32" ? "amble-proof.cmd" : "amble-proof",
    );
    try {
      await writeFile(
        filename,
        process.platform === "win32"
          ? `@echo invoked > "${marker}"\r\n`
          : `#!/bin/sh\nprintf invoked > '${marker}'\n`,
      );
      if (process.platform !== "win32") await chmod(filename, 0o755);
      process.env.PATH = directory;
      expect(await locateCliTool("amble-proof")).toBe("found");
      expect(await locateCliTool(filename)).toBe("found");
      expect(await locateCliTool("amble-proof-missing")).toBe("not-found");
      await expect(access(marker)).rejects.toMatchObject({ code: "ENOENT" });
      expect(await locateCliTool(directory)).toBe("not-found");
    } finally {
      process.env.PATH = previousPath;
      await removeTempDir(directory);
    }
  });
  it("bounds IO and reports failed or timed-out lookup as unknown", async () => {
    const locate = vi.fn(async (command: string) => {
      if (command === "failure") throw new Error("private path");
      return new Promise<"found">(() => {});
    });
    const results = await findCliTools(
      Array.from({ length: 7 }, (_, index) => ({
        name: String(index),
        command: index ? `slow-${index}` : "failure",
      })),
      locate,
      20,
    );
    expect(results).toHaveLength(7);
    expect(results.every((tool) => tool.status === "unknown")).toBe(true);
    expect(locate.mock.calls.length).toBeLessThanOrEqual(5);
    expect(JSON.stringify(results)).not.toContain("private path");
  });

  it("does not start extra unresolved IO after a deadline timer when the wall clock lags", async () => {
    vi.useFakeTimers();
    try {
      const now = vi.spyOn(Date, "now").mockReturnValue(1000);
      const locate = vi.fn(async (command: string) => {
        if (command === "failure") throw new Error("private path");
        return new Promise<"found">(() => {});
      });
      const result = findCliTools(
        Array.from({ length: 7 }, (_, index) => ({
          name: String(index),
          command: index ? `slow-${index}` : "failure",
        })),
        locate,
        20,
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(locate).toHaveBeenCalledTimes(5);
      now.mockReturnValue(1019);
      await vi.advanceTimersByTimeAsync(20);
      const results = await result;
      expect(results.map((tool) => tool.name)).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
      expect(results.every((tool) => tool.status === "unknown")).toBe(true);
      expect(locate.mock.calls.length).toBeLessThanOrEqual(5);
      expect(JSON.stringify(results)).not.toContain("private path");
    } finally {
      vi.clearAllTimers();
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
});
