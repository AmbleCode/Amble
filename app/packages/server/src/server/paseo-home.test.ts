// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { resolveAmbleHome, resolveAmbleHomePath } from "./amble-home.js";
import { resolvePaseoHome } from "./paseo-home.js";

describe("resolvePaseoHome", () => {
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

  test.each([
    ["unset", {}],
    ["empty", { AMBLE_HOME: "", LYRE_HOME: "", PASEO_HOME: "" }],
    ["whitespace", { AMBLE_HOME: " \t\n ", PASEO_HOME: "   " }],
  ])("uses the default home when the home variables are %s", (_label, env) => {
    const parent = fakeUserHome();
    expect(resolvePaseoHome(env)).toBe(path.join(parent, ".amble"));
  });

  test("a blank value does not hide the next variable", () => {
    expect(resolvePaseoHome({ AMBLE_HOME: " ", PASEO_HOME: "selected-home" })).toBe(
      path.resolve("selected-home"),
    );
  });

  test("resolves an explicit relative home against the working directory", () => {
    expect(resolvePaseoHome({ PASEO_HOME: "." })).toBe(process.cwd());
  });

  test("the compatibility entry shares the Amble resolver", () => {
    const env = { AMBLE_HOME: "selected-home", PASEO_HOME: "legacy-home" };
    expect(resolvePaseoHome(env)).toBe(resolveAmbleHome(env));
    expect(resolveAmbleHomePath(env)).toBe(path.resolve("selected-home"));
  });

  test("resolves explicit homes without creating them, AMBLE_ over LYRE_ over PASEO_", () => {
    const parent = fakeUserHome();
    const paseoHome = path.join(parent, "home");
    expect(resolvePaseoHome({ PASEO_HOME: paseoHome })).toBe(paseoHome);
    expect(existsSync(paseoHome)).toBe(false);
    expect(resolvePaseoHome({ AMBLE_HOME: "~/a", LYRE_HOME: "~/l", PASEO_HOME: "~/p" })).toBe(
      path.join(parent, "a"),
    );
    expect(resolvePaseoHome({ LYRE_HOME: "~/l", PASEO_HOME: "~/p" })).toBe(path.join(parent, "l"));
  });

  test("defaults to a separate Amble home and leaves other data untouched", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".paseo"));
    writeFileSync(path.join(parent, ".paseo", "config.json"), "upstream");
    expect(resolvePaseoHome({})).toBe(path.join(parent, ".amble"));
    expect(existsSync(path.join(parent, ".amble"))).toBe(false);
  });

  test("keeps an existing pre-rename home in place instead of moving it", () => {
    const parent = fakeUserHome();
    mkdirSync(path.join(parent, ".lyre-foundation"));
    expect(resolvePaseoHome({})).toBe(path.join(parent, ".lyre-foundation"));
    mkdirSync(path.join(parent, ".amble"));
    expect(resolvePaseoHome({})).toBe(path.join(parent, ".amble"));
  });
});
