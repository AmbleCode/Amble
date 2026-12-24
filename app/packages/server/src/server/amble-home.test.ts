// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { resolveAmbleHome, resolveAmbleHomePath } from "./amble-home.js";
import { resolveAmbleHome } from "./amble-home-compat.js";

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

  test("the compatibility entry shares the Amble resolver", () => {
    const env = { AMBLE_HOME: "selected-home", PASEO_HOME: "legacy-home" };
    expect(resolvePaseoHome(env)).toBe(resolveAmbleHome(env));
    expect(resolveAmbleHomePath(env)).toBe(path.resolve("selected-home"));
  });

  test("resolves explicit homes without creating them, AMBLE_ over LYRE_ over PASEO_", () => {
    const parent = fakeUserHome();
    const ambleHome = path.join(parent, "home");
    expect(resolveAmbleHome({ AMBLE_HOME: ambleHome })).toBe(ambleHome);
    expect(existsSync(ambleHome)).toBe(false);
    expect(resolveAmbleHome({ AMBLE_HOME: "~/a", LYRE_HOME: "~/l", PASEO_HOME: "~/p" })).toBe(
      path.join(parent, "a"),
    );
    expect(resolveAmbleHome({ LYRE_HOME: "~/l", AMBLE_HOME: "~/p" })).toBe(path.join(parent, "l"));
  });

  test("defaults to a separate Amble home and leaves other data untouched", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".amble"));
    writeFileSync(path.join(parent, ".amble", "config.json"), "upstream");
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".amble"));
    expect(existsSync(path.join(parent, ".amble"))).toBe(false);
  });

  test("keeps an existing pre-rename home in place instead of moving it", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".lyre-foundation"));
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".lyre-foundation"));
    mkdirSync(path.join(parent, ".amble"));
    expect(resolveAmbleHome({})).toBe(path.join(parent, ".amble"));
  });
});
