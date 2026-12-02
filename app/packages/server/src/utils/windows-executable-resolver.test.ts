import { describe, expect, test, vi } from "vitest";

import {
  NEGATIVE_TTL_MS,
  POSITIVE_TTL_MS,
  STAT_CONCURRENCY,
  WindowsExecutableResolver,
} from "./windows-executable-resolver.js";

// Platform independent: only win32 path semantics and an in-memory filesystem.
function harness(initial: string[] = []) {
  const files = new Set(initial.map((file) => file.toLowerCase()));
  let clock = 1_000;
  const syncStats: string[] = [];
  const asyncStats: string[] = [];
  const resolver = new WindowsExecutableResolver({
    now: () => clock,
    isFileSync: (file) => {
      syncStats.push(file);
      return files.has(file.toLowerCase());
    },
    isFileAsync: async (file) => {
      asyncStats.push(file);
      return files.has(file.toLowerCase());
    },
  });
  return {
    resolver,
    files,
    syncStats,
    asyncStats,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const env = (pathValue: string, pathExt = ".com;.exe;.bat;.cmd"): NodeJS.ProcessEnv => ({
  Path: pathValue,
  PathExt: pathExt,
});
const options = (pathValue: string, cwd = "C:\\work") => ({ cwd, env: env(pathValue) });

describe("WindowsExecutableResolver", () => {
  test("keeps cwd first, then PATH order, then PATHEXT order", () => {
    const h = harness(["C:\\b\\tool.cmd", "C:\\b\\tool.exe", "C:\\c\\tool.exe"]);
    expect(h.resolver.resolveSync("tool", options("C:\\a;C:\\b;C:\\c"))).toBe("C:\\b\\tool.exe");
    h.files.add("c:\\work\\tool.com");
    expect(h.resolver.resolveSync("tool", options("C:\\a;C:\\b;C:\\c"))).toBe("C:\\work\\tool.com");
  });

  test("a warm lookup costs one stat, not a PATH walk", () => {
    const h = harness(["C:\\last\\tool.exe"]);
    const pathValue = Array.from({ length: 40 }, (_, i) => `C:\\dir${i}`).join(";") + ";C:\\last";
    expect(h.resolver.resolveSync("tool", options(pathValue))).toBe("C:\\last\\tool.exe");
    const cold = h.syncStats.length;
    expect(cold).toBeGreaterThan(100);
    h.syncStats.length = 0;
    for (let i = 0; i < 25; i += 1) {
      expect(h.resolver.resolveSync("tool", options(pathValue))).toBe("C:\\last\\tool.exe");
    }
    // 4 cwd candidates + 1 verification stat per call.
    expect(h.syncStats.length).toBe(25 * 5);
  });

  test("is shared across different working directories when PATH is absolute", () => {
    const h = harness(["C:\\bin\\git.exe"]);
    h.resolver.resolveSync("git", options("C:\\bin", "C:\\repo1"));
    h.syncStats.length = 0;
    expect(h.resolver.resolveSync("git", options("C:\\bin", "C:\\repo2"))).toBe("C:\\bin\\git.exe");
    expect(h.syncStats).toHaveLength(5);
  });

  test("keys on cwd when a PATH entry is relative", () => {
    const h = harness(["C:\\repo1\\rel\\tool.exe"]);
    expect(h.resolver.resolveSync("tool", options("rel", "C:\\repo1"))).toBe(
      "C:\\repo1\\rel\\tool.exe",
    );
    expect(h.resolver.resolveSync("tool", options("rel", "C:\\repo2"))).toBeNull();
  });

  test("positive entries expire after the TTL and are re-verified on every hit", () => {
    const h = harness(["C:\\bin\\tool.exe"]);
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBe("C:\\bin\\tool.exe");
    h.files.delete("c:\\bin\\tool.exe");
    h.files.add("c:\\other\\tool.exe");
    // The cached file vanished: the hit is rejected and the walk repeats.
    expect(h.resolver.resolveSync("tool", options("C:\\bin;C:\\other"))).toBe(
      "C:\\other\\tool.exe",
    );
    h.advance(POSITIVE_TTL_MS + 1);
    h.syncStats.length = 0;
    h.resolver.resolveSync("tool", options("C:\\bin;C:\\other"));
    expect(h.syncStats.length).toBeGreaterThan(5);
  });

  test("negative results use the shorter TTL and are invalidated on demand", () => {
    const h = harness();
    expect(NEGATIVE_TTL_MS).toBeLessThan(POSITIVE_TTL_MS);
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBeNull();
    h.files.add("c:\\bin\\tool.exe");
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBeNull();
    h.resolver.invalidateCommand("tool");
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBe("C:\\bin\\tool.exe");

    const h2 = harness();
    expect(h2.resolver.resolveSync("tool", options("C:\\bin"))).toBeNull();
    h2.files.add("c:\\bin\\tool.exe");
    h2.advance(NEGATIVE_TTL_MS + 1);
    expect(h2.resolver.resolveSync("tool", options("C:\\bin"))).toBe("C:\\bin\\tool.exe");
  });

  test("a file created in cwd is seen immediately even after a cached miss", () => {
    const h = harness();
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBeNull();
    h.files.add("c:\\work\\tool.exe");
    expect(h.resolver.resolveSync("tool", options("C:\\bin"))).toBe("C:\\work\\tool.exe");
  });

  test("command with a path separator or extension keeps literal semantics", () => {
    const h = harness(["C:\\tools\\x.cmd", "C:\\work\\sub\\y.exe"]);
    expect(h.resolver.resolveSync("C:\\tools\\x.cmd", options("C:\\ignored"))).toBe(
      "C:\\tools\\x.cmd",
    );
    expect(h.resolver.resolveSync("sub\\y", options("C:\\ignored"))).toBe("C:\\work\\sub\\y.exe");
    expect(h.resolver.resolveSync("C:\\tools\\missing", options("C:\\ignored"))).toBeNull();
  });

  test("honours a child PATHEXT and ignores unsupported extensions", () => {
    const h = harness(["C:\\bin\\tool.bat", "C:\\bin\\tool.js", "C:\\bin\\tool.cmd"]);
    const child = { cwd: "C:\\work", env: env("C:\\bin", ".js;.cmd;.bat") };
    expect(h.resolver.resolveSync("tool", child)).toBe("C:\\bin\\tool.cmd");
  });

  test("a cold synchronous walk is bounded by the deadline and falls back to the command", async () => {
    const h = harness(["C:\\dir9\\tool.exe"]);
    let slow = true;
    const base = h.resolver as unknown as { deps: { isFileSync: (f: string) => boolean } };
    const original = base.deps.isFileSync;
    base.deps.isFileSync = (file) => {
      if (slow) h.advance(900);
      return original(file);
    };
    const pathValue = Array.from({ length: 10 }, (_, i) => `C:\\dir${i}`).join(";");
    const started = h.syncStats.length;
    expect(h.resolver.resolveSync("tool", options(pathValue))).toBe("tool");
    // Deadline 2000 ms with 900 ms per stat: only a handful of stats happened.
    expect(h.syncStats.length - started).toBeLessThan(10);
    // The fallback is remembered, so the next spawn does not block again.
    slow = false;
    const before = h.syncStats.length;
    expect(h.resolver.resolveSync("tool", options(pathValue))).toBe("tool");
    expect(h.syncStats.length - before).toBe(4);
    // The background async resolution replaces the fallback with the real answer.
    await vi.waitFor(() => {
      expect(h.resolver.resolveSync("tool", options(pathValue))).toBe("C:\\dir9\\tool.exe");
    });
  });

  test("async resolution never uses synchronous stats and respects ordering", async () => {
    const h = harness(["C:\\b\\tool.cmd", "C:\\b\\tool.exe", "C:\\c\\tool.exe"]);
    await expect(h.resolver.resolve("tool", options("C:\\a;C:\\b;C:\\c"))).resolves.toBe(
      "C:\\b\\tool.exe",
    );
    expect(h.syncStats).toHaveLength(0);
    // Warm async hit verifies the cached file with one sync stat only.
    await expect(h.resolver.resolve("tool", options("C:\\a;C:\\b;C:\\c"))).resolves.toBe(
      "C:\\b\\tool.exe",
    );
    expect(h.syncStats).toHaveLength(1);
  });

  test("async resolution caps concurrent stats", async () => {
    const files = new Set<string>();
    let active = 0;
    let peak = 0;
    const resolver = new WindowsExecutableResolver({
      isFileAsync: async (file) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        return files.has(file);
      },
    });
    const pathValue = Array.from({ length: 30 }, (_, i) => `C:\\dir${i}`).join(";");
    await resolver.resolve("tool", options(pathValue));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(STAT_CONCURRENCY);
  });

  test("concurrent async lookups for one key are single-flight", async () => {
    const h = harness(["C:\\bin\\tool.exe"]);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => h.resolver.resolve("tool", options("C:\\a;C:\\bin"))),
    );
    expect(new Set(results)).toEqual(new Set(["C:\\bin\\tool.exe"]));
    // 4 cwd candidates per call plus a single shared PATH walk (8 candidates).
    expect(h.asyncStats.length).toBeLessThanOrEqual(10 * 4 + 8);
  });

  test("async resolution falls back to the plain command after the deadline", async () => {
    let clock = 0;
    const resolver = new WindowsExecutableResolver({
      now: () => clock,
      isFileSync: () => false,
      isFileAsync: async () => {
        clock += 1_500;
        return false;
      },
    });
    const pathValue = Array.from({ length: 30 }, (_, i) => `C:\\dir${i}`).join(";");
    await expect(resolver.resolve("tool", options(pathValue))).resolves.toBe("tool");
  });

  test("invalidate drops every cached lookup", () => {
    const h = harness(["C:\\bin\\tool.exe"]);
    h.resolver.resolveSync("tool", options("C:\\bin"));
    h.resolver.invalidate();
    h.syncStats.length = 0;
    h.resolver.resolveSync("tool", options("C:\\bin"));
    expect(h.syncStats.length).toBeGreaterThan(5);
  });
});
