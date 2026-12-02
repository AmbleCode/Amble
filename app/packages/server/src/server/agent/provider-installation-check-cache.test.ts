import { describe, expect, test, vi } from "vitest";
import {
  INSTALLATION_FAILURE_BASE_TTL_MS,
  INSTALLATION_FAILURE_MAX_TTL_MS,
  INSTALLATION_MISSING_TTL_MS,
  INSTALLATION_POSITIVE_TTL_MS,
  InstallationCheckCache,
} from "./provider-installation-check-cache.js";

function clock() {
  let now = 1_000;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("InstallationCheckCache", () => {
  test("remembers a positive answer for its TTL and then checks again", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    const check = vi.fn(async () => true);
    await expect(cache.check("k", "codex", check)).resolves.toBe(true);
    await expect(cache.check("k", "codex", check)).resolves.toBe(true);
    expect(check).toHaveBeenCalledTimes(1);
    time.advance(INSTALLATION_POSITIVE_TTL_MS + 1);
    await expect(cache.check("k", "codex", check)).resolves.toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("remembers a missing CLI for the longer negative TTL", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    const check = vi.fn(async () => false);
    await expect(cache.check("k", "codex", check)).resolves.toBe(false);
    time.advance(INSTALLATION_POSITIVE_TTL_MS + 1);
    await expect(cache.check("k", "codex", check)).resolves.toBe(false);
    expect(check).toHaveBeenCalledTimes(1);
    time.advance(INSTALLATION_MISSING_TTL_MS);
    await cache.check("k", "codex", check);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("a CLI that stays missing is checked less often, up to every thirty minutes", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    const check = vi.fn(async () => false);
    await cache.check("k", "muse", check);
    for (const [index, minutes] of [5, 10, 20, 30, 30].entries()) {
      time.advance(minutes * 60_000 - 1);
      await cache.check("k", "muse", check);
      expect(check).toHaveBeenCalledTimes(index + 1);
      time.advance(1);
      await cache.check("k", "muse", check);
      expect(check).toHaveBeenCalledTimes(index + 2);
    }
    // A change to the provider starts again at the first step.
    cache.invalidate(["muse"]);
    await cache.check("k", "muse", check);
    time.advance(INSTALLATION_MISSING_TTL_MS);
    await cache.check("k", "muse", check);
    expect(check).toHaveBeenCalledTimes(8);
  });

  test("shares one in-flight check between concurrent callers", async () => {
    const cache = new InstallationCheckCache();
    let release: (value: boolean) => void = () => {};
    const check = vi.fn(() => new Promise<boolean>((resolve) => (release = resolve)));
    const results = [
      cache.check("k", "codex", check),
      cache.check("k", "codex", check),
      cache.check("k", "codex", check),
    ];
    await Promise.resolve();
    release(true);
    await expect(Promise.all(results)).resolves.toEqual([true, true, true]);
    expect(check).toHaveBeenCalledTimes(1);
  });

  test("replays a failure with exponential backoff capped at thirty minutes", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    const error = new Error("PROVIDER_SETUP_TIMEOUT");
    const check = vi.fn(async (): Promise<boolean> => {
      throw error;
    });
    await expect(cache.check("k", "codex", check)).rejects.toBe(error);
    await expect(cache.check("k", "codex", check)).rejects.toBe(error);
    expect(check).toHaveBeenCalledTimes(1);

    let expected = INSTALLATION_FAILURE_BASE_TTL_MS;
    for (let round = 2; round <= 6; round += 1) {
      time.advance(expected - 1);
      await expect(cache.check("k", "codex", check)).rejects.toBe(error);
      expect(check).toHaveBeenCalledTimes(round - 1);
      time.advance(1);
      await expect(cache.check("k", "codex", check)).rejects.toBe(error);
      expect(check).toHaveBeenCalledTimes(round);
      expected = Math.min(INSTALLATION_FAILURE_MAX_TTL_MS, expected * 2);
    }
    expect(expected).toBe(INSTALLATION_FAILURE_MAX_TTL_MS);
  });

  test("a success clears the failure backoff", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    let fail = true;
    const check = vi.fn(async () => {
      if (fail) throw new Error("boom");
      return true;
    });
    await expect(cache.check("k", "codex", check)).rejects.toThrow("boom");
    time.advance(INSTALLATION_FAILURE_BASE_TTL_MS);
    await expect(cache.check("k", "codex", check)).rejects.toThrow("boom");
    fail = false;
    time.advance(INSTALLATION_FAILURE_BASE_TTL_MS * 2);
    await expect(cache.check("k", "codex", check)).resolves.toBe(true);
    fail = true;
    time.advance(INSTALLATION_POSITIVE_TTL_MS);
    await expect(cache.check("k", "codex", check)).rejects.toThrow("boom");
    // Back to the first backoff step, not the third.
    time.advance(INSTALLATION_FAILURE_BASE_TTL_MS);
    await expect(cache.check("k", "codex", check)).rejects.toThrow("boom");
    expect(check).toHaveBeenCalledTimes(5);
  });

  test("a forced check bypasses a fresh answer and updates it", async () => {
    const cache = new InstallationCheckCache();
    let installed = false;
    const check = vi.fn(async () => installed);
    await expect(cache.check("k", "codex", check)).resolves.toBe(false);
    installed = true;
    await expect(cache.check("k", "codex", check)).resolves.toBe(false);
    await expect(cache.check("k", "codex", check, { force: true })).resolves.toBe(true);
    await expect(cache.check("k", "codex", check)).resolves.toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("a forced check does not join an unforced check already in flight", async () => {
    const cache = new InstallationCheckCache();
    const releases: Array<(value: boolean) => void> = [];
    const check = vi.fn(() => new Promise<boolean>((resolve) => releases.push(resolve)));
    const background = cache.check("k", "codex", check);
    const forcedA = cache.check("k", "codex", check, { force: true });
    const forcedB = cache.check("k", "codex", check, { force: true });
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(2);
    releases.forEach((release) => release(true));
    await expect(Promise.all([background, forcedA, forcedB])).resolves.toEqual([true, true, true]);
    expect(check).toHaveBeenCalledTimes(2);
  });

  test("invalidating a base provider forgets its answer and ignores a check that began earlier", async () => {
    const cache = new InstallationCheckCache();
    let release: (value: boolean) => void = () => {};
    const stale = cache.check("k", "codex", () => new Promise<boolean>((r) => (release = r)));
    await Promise.resolve();
    cache.invalidate(["codex"]);
    const fresh = vi.fn(async () => false);
    await expect(cache.check("k", "codex", fresh)).resolves.toBe(false);
    release(true);
    await expect(stale).resolves.toBe(true);
    // The stale answer must not overwrite the newer one.
    await expect(cache.check("k", "codex", fresh)).resolves.toBe(false);
    expect(fresh).toHaveBeenCalledTimes(1);

    cache.invalidate(["codex"]);
    await cache.check("k", "codex", fresh);
    expect(fresh).toHaveBeenCalledTimes(2);
  });

  test("limits how many background checks run at once and a hung check frees its slot on timeout", async () => {
    const cache = new InstallationCheckCache({ concurrency: 2 });
    let running = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    const make = () => () =>
      new Promise<boolean>((resolve) => {
        running += 1;
        peak = Math.max(peak, running);
        releases.push(() => {
          running -= 1;
          resolve(true);
        });
      });
    const all = ["a", "b", "c", "d"].map((key) => cache.check(key, key, make()));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(running).toBe(2);
    while (releases.length > 0) {
      releases.shift()!();
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    await Promise.all(all);
    expect(peak).toBe(2);

    // A check that rejects (as a timed-out check does) releases its slot for the next one.
    const hung = cache.check("h1", "h1", async () => {
      throw new Error("PROVIDER_SETUP_TIMEOUT");
    });
    await expect(hung).rejects.toThrow("PROVIDER_SETUP_TIMEOUT");
    await expect(cache.check("h2", "h2", async () => true)).resolves.toBe(true);
  });

  test("remembers that a CLI was found until it is found missing or invalidated", async () => {
    const time = clock();
    const cache = new InstallationCheckCache({ now: time.now });
    expect(cache.lastInstalled("k")).toBe(false);
    await cache.check("k", "codex", async () => true);
    time.advance(INSTALLATION_POSITIVE_TTL_MS + 1);
    expect(cache.lastInstalled("k")).toBe(true);
    // A failed or timed-out check says nothing about the install.
    await expect(
      cache.check("k", "codex", async () => {
        throw new Error("PROVIDER_SETUP_TIMEOUT");
      }),
    ).rejects.toThrow("PROVIDER_SETUP_TIMEOUT");
    expect(cache.lastInstalled("k")).toBe(true);
    await cache.check("k", "codex", async () => false, { force: true });
    expect(cache.lastInstalled("k")).toBe(false);
    await cache.check("k", "codex", async () => true, { force: true });
    cache.invalidate(["codex"]);
    expect(cache.lastInstalled("k")).toBe(false);
  });

  test("observe returns a fresh answer or the running check, and never starts one", async () => {
    const cache = new InstallationCheckCache();
    expect(cache.observe("k")).toBeUndefined();
    let release: (value: boolean) => void = () => {};
    const running = cache.check("k", "codex", () => new Promise<boolean>((r) => (release = r)));
    await Promise.resolve();
    const observed = cache.observe("k");
    expect(observed).toBeInstanceOf(Promise);
    release(false);
    await running;
    await expect(observed).resolves.toEqual({ state: "missing" });
    expect(cache.observe("k")).toEqual({ state: "missing" });
    expect(cache.peek("other")).toBeUndefined();
  });
});
