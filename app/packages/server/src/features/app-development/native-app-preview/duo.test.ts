import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { duoPoseOf, isDuo, launchableHelper, resolveDuoHelper } from "./duo.js";

test("the screen is read from a frame's size, however it is turned", () => {
  expect(duoPoseOf({ width: 1398, height: 2034 })).toBe("folded");
  expect(duoPoseOf({ width: 2034, height: 1398 })).toBe("folded");
  expect(duoPoseOf({ width: 2853, height: 2007 })).toBe("open");
  expect(duoPoseOf({ width: 2007, height: 2853 })).toBe("open");
  expect(isDuo("com.apple.CoreSimulator.SimDeviceType.iPhone-Duo")).toBe(true);
  expect(isDuo("com.apple.CoreSimulator.SimDeviceType.iPhone-17")).toBe(false);
});

test("the helper is only offered on Apple silicon Macs with an absolute directory", () => {
  const env = { LYRE_SERVE_SIM_DIR: "/opt/serve-sim" };
  expect(resolveDuoHelper(env, "darwin", "arm64")).toBe("/opt/serve-sim/serve-sim-duo-hid");
  expect(resolveDuoHelper(env, "darwin", "x64")).toBeUndefined();
  expect(resolveDuoHelper(env, "linux", "arm64")).toBeUndefined();
  expect(resolveDuoHelper({ LYRE_SERVE_SIM_DIR: "relative" }, "darwin", "arm64")).toBeUndefined();
  expect(resolveDuoHelper({}, "darwin", "arm64")).toBeUndefined();
});

// The private-directory checks read POSIX modes, which Windows does not have.
test.skipIf(process.platform === "win32")(
  "a hardened-runtime helper is run from an ad-hoc signed copy",
  async () => {
    const root = await createTempDir("duo-helper-");
    try {
      const helper = path.join(root, "serve-sim-duo-hid");
      await writeFile(helper, "binary");
      const signed = vi.fn(async (args: string[]) => ({
        status: 0,
        output: args[0] === "-d" ? "CodeDirectory flags=0x10000(runtime)" : "",
      }));
      const copy = await launchableHelper(helper, {
        codesign: signed,
        cacheDir: path.join(root, "c"),
      });
      expect(copy).not.toBe(helper);
      expect(copy.startsWith(path.join(root, "c"))).toBe(true);
      expect(signed).toHaveBeenCalledWith(["-f", "-s", "-", expect.any(String)]);
      const plain = async () => ({ status: 0, output: "CodeDirectory flags=0x2(adhoc)" });
      await expect(launchableHelper(helper, { codesign: plain })).resolves.toBe(helper);
    } finally {
      await removeTempDir(root);
    }
  },
);
