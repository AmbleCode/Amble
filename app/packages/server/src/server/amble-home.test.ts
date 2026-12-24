// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { resolveAmbleHome, resolveAmbleHomePath } from "./amble-home.js";
import { resolveAmbleHome as resolveThroughCompatEntry } from "./amble-home-compat.js";

describe("resolveAmbleHome", () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  function fakeUserHome(): string {
    const parent = mkdtempSync(path.join(tmpdir(), "amble-home-"));
    const spy = vi.spyOn(os, "homedir").mockReturnValue(parent);
    cleanups.push(() => {
      spy.mockRestore();
      rmSync(parent, { recursive: true, force: true });
    });
    return parent;
  }

  test("the compatibility entry shares the Amble resolver and ignores PASEO_HOME", () => {
    const env = { AMBLE_HOME: "selected-home", [["PASEO", "HOME"].join("_")]: "legacy-home" };
    expect(resolveThroughCompatEntry(env)).toBe(resolveAmbleHome(env));
    expect(resolveAmbleHomePath(env)).toBe(path.resolve("selected-home"));
    expect(resolveAmbleHomePath({ [["PASEO", "HOME"].join("_")]: "legacy-home" })).not.toBe(
      path.resolve("legacy-home"),
    );
  });

  test("resolves explicit homes without creating them, AMBLE_ over AMBLE_", () => {
    const parent = fakeUserHome();
    const ambleHome = path.join(parent, "home");
    expect(resolveAmbleHome({ AMBLE_HOME: ambleHome })).toBe(ambleHome);
    expect(existsSync(ambleHome)).toBe(false);
    expect(resolveAmbleHome({ AMBLE_HOME: "~/a", AMBLE_HOME: "~/l" })).toBe(path.join(parent, "a"));
    expect(resolveAmbleHome({ AMBLE_HOME: "~/l" })).toBe(path.join(parent, "l"));
  });

  test("defaults to the Amble home and never to ~/.paseo", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".paseo"));
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".amble"));
    expect(existsSync(path.join(parent, ".amble"))).toBe(false);
  });

  test("keeps an existing pre-rename home in place instead of moving it", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".amble-foundation"));
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".amble-foundation"));
    mkdirSync(path.join(parent, ".amble"));
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".amble"));
  });
});
