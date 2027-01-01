import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { applyProductEnvAliases, isPaseoInstalled } from "./amble-env.js";

const installed = () => true;
const absent = () => false;

function apply(env: NodeJS.ProcessEnv, paseoInstalled: () => boolean): NodeJS.ProcessEnv {
  applyProductEnvAliases(env, paseoInstalled);
  return env;
}

describe("Paseo's home and listen address", () => {
  const paseo = { PASEO_HOME: "/paseo-data", PASEO_LISTEN: "127.0.0.1:6767" };

  test("are ignored where Paseo is installed", () => {
    expect(apply({ ...paseo }, installed)).toEqual({});
  });

  test("keep working where Paseo is not installed", () => {
    expect(apply({ ...paseo }, absent)).toEqual(paseo);
  });

  test("give way to the Amble names", () => {
    const env = apply(
      { ...paseo, AMBLE_HOME: "/amble-data", LYRE_LISTEN: "127.0.0.1:6777" },
      installed,
    );
    expect(env.PASEO_HOME).toBe("/amble-data");
    expect(env.PASEO_LISTEN).toBe("127.0.0.1:6777");
  });

  test("are kept where a launcher says they are Amble's", () => {
    const env = apply({ ...paseo, AMBLE_INHERIT_PASEO_ENV: "1" }, installed);
    expect(env.PASEO_HOME).toBe("/paseo-data");
    expect(env.PASEO_LISTEN).toBe("127.0.0.1:6767");
  });

  test("leave other PASEO_ settings alone", () => {
    expect(apply({ PASEO_PASSWORD: "secret" }, installed)).toEqual({ PASEO_PASSWORD: "secret" });
  });

  test("Paseo counts as installed once its daemon has written a config", () => {
    const userHome = mkdtempSync(path.join(os.tmpdir(), "amble-paseo-installed-"));
    try {
      mkdirSync(path.join(userHome, ".paseo"));
      expect(isPaseoInstalled(userHome)).toBe(false);
      writeFileSync(path.join(userHome, ".paseo", "config.json"), "{}");
      expect(isPaseoInstalled(userHome)).toBe(true);
    } finally {
      rmSync(userHome, { recursive: true, force: true });
    }
  });
});
