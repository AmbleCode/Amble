// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  ComputerHomeError,
  acquireBot,
  acceptBrowserCheckpoint,
  assertBotScreenAction,
  browserProfileKeyForHome,
  checkpointFiles,
  createComputerHomeStore,
  createHomeCheckpoint,
  createScreenLeaseState,
  expireIdleUser,
  markBotReobserved,
  releaseUser,
  renewUser,
  restoreHomeCheckpoint,
  takeOverByUser,
  type BrowserCheckpointRef,
  type HomeCheckpoint,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const directories: string[] = [];

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await removeTempDir(directory);
  }
});

function expectHomeError(fn: () => unknown, code: string): void {
  try {
    fn();
    throw new Error("Expected ComputerHomeError");
  } catch (error) {
    expect(error).toBeInstanceOf(ComputerHomeError);
    expect((error as ComputerHomeError).code).toBe(code);
  }
}

function makeCheckpoint(
  overrides: Partial<Parameters<typeof createHomeCheckpoint>[0]> = {},
): HomeCheckpoint {
  return createHomeCheckpoint({
    homeId: "home-1",
    botId: "bot-a",
    mode: "team",
    files: { "notes/todo.md": "hello", "config.json": "{}" },
    now: 1_000,
    browser: { checkpointVersion: 1 },
    ...overrides,
  });
}

describe("home checkpoint files", () => {
  test("accepts and sorts safe relative paths", () => {
    const files = checkpointFiles({ "b/file.txt": "b", "a/file.txt": "a" });
    expect(Object.keys(files)).toEqual(["a/file.txt", "b/file.txt"]);
  });

  test("rejects traversal, absolute, drive and backslash paths", () => {
    const badPaths = [
      "",
      "/etc/passwd",
      "../secret",
      "a/../../secret",
      "a/../b",
      "a//b",
      "a/./b",
      "a\\b",
      "C:/windows/system32",
      "C:drive",
      " leading",
      "trailing ",
      "nul\0byte",
      "line\nbreak",
    ];
    for (const bad of badPaths) {
      expect(() => checkpointFiles({ [bad]: "x" })).toThrow(ComputerHomeError);
    }
  });

  test("rejects duplicate paths after NFC normalization", () => {
    const composed = "caf\u00e9.txt";
    const decomposed = "cafe\u0301.txt";
    expect(() => checkpointFiles({ [composed]: "a", [decomposed]: "b" })).toThrow(
      ComputerHomeError,
    );
  });

  test("rejects file count, per-file size and total size bounds", () => {
    const tooMany = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`file-${index}.txt`, "x"]),
    );
    expect(() => checkpointFiles(tooMany)).toThrow(ComputerHomeError);
    expect(() => checkpointFiles({ "big.txt": "x".repeat(256 * 1024 + 1) })).toThrow(
      ComputerHomeError,
    );
    const nearMax = "x".repeat(256 * 1024);
    const totalTooLarge = Object.fromEntries(
      Array.from({ length: 9 }, (_, index) => [`file-${index}.txt`, nearMax]),
    );
    expect(() => checkpointFiles(totalTooLarge)).toThrow(ComputerHomeError);
  });
});

describe("team and private homes", () => {
  test("browser profile keys are shared for team and isolated for private", () => {
    const teamA = browserProfileKeyForHome("home-1", "team", "bot-a");
    const teamB = browserProfileKeyForHome("home-1", "team", "bot-b");
    expect(teamA).toBe(teamB);
    expect(teamA).toBe(browserProfileKeyForHome("home-1", "team"));

    const privateA = browserProfileKeyForHome("home-1", "private", "bot-a");
    const privateB = browserProfileKeyForHome("home-1", "private", "bot-b");
    expect(privateA).not.toBe(privateB);
    expect(privateA).not.toBe(teamA);
  });

  test("createHomeCheckpoint derives the browser key and rejects mismatches", () => {
    const team = makeCheckpoint();
    expect(team.browser.profileKey).toBe(browserProfileKeyForHome("home-1", "team"));
    expect(team.generation).toBe(1);
    expect(team.createdAt).toBe(1_000);

    const privateHome = makeCheckpoint({ mode: "private", botId: "bot-a" });
    expect(privateHome.browser.profileKey).toBe(
      browserProfileKeyForHome("home-1", "private", "bot-a"),
    );
    expectHomeError(
      () => makeCheckpoint({ browser: { profileKey: "wrong-key", checkpointVersion: 1 } }),
      "PROFILE_KEY_MISMATCH",
    );
  });

  test("private restore accepts only its own private checkpoint", () => {
    const privateHome = makeCheckpoint({ mode: "private", botId: "bot-a" });
    const restored = restoreHomeCheckpoint(privateHome, {
      mode: "private",
      botId: "bot-a",
      now: 2_000,
    });
    expect(restored).toMatchObject({
      homeId: "home-1",
      botId: "bot-a",
      mode: "private",
      generation: 1,
      restoredAt: 2_000,
      files: { "config.json": "{}", "notes/todo.md": "hello" },
    });
    expect(restored.browser.profileKey).toBe(privateHome.browser.profileKey);

    expectHomeError(
      () => restoreHomeCheckpoint(privateHome, { mode: "team", now: 2_000 }),
      "MODE_MISMATCH",
    );
    expectHomeError(
      () =>
        restoreHomeCheckpoint(privateHome, {
          mode: "private",
          botId: "bot-b",
          now: 2_000,
        }),
      "BOT_MISMATCH",
    );

    const teamHome = makeCheckpoint();
    expectHomeError(
      () => restoreHomeCheckpoint(teamHome, { mode: "private", now: 2_000 }),
      "MODE_MISMATCH",
    );
    expectHomeError(
      () => restoreHomeCheckpoint(teamHome, { mode: "team", homeId: "home-2", now: 2_000 }),
      "HOME_MISMATCH",
    );
  });

  test("browser checkpoint fence accepts only newer versions in the same generation", () => {
    const base: BrowserCheckpointRef = {
      homeId: "home-1",
      profileKey: "profile-1",
      generation: 2,
      checkpointVersion: 3,
    };
    expect(
      acceptBrowserCheckpoint(base, {
        ...base,
        checkpointVersion: 4,
      }),
    ).toEqual({ accepted: true });

    expect(acceptBrowserCheckpoint(base, { ...base, checkpointVersion: 3 })).toEqual({
      accepted: false,
      reason: "STALE_CHECKPOINT",
    });
    expect(acceptBrowserCheckpoint(base, { ...base, checkpointVersion: 2 })).toEqual({
      accepted: false,
      reason: "STALE_CHECKPOINT",
    });
    expect(
      acceptBrowserCheckpoint(base, {
        ...base,
        generation: 1,
        checkpointVersion: 10,
      }),
    ).toEqual({ accepted: false, reason: "STALE_GENERATION" });
    expect(
      acceptBrowserCheckpoint(base, {
        ...base,
        generation: 3,
        checkpointVersion: 10,
      }),
    ).toEqual({ accepted: false, reason: "GENERATION_MISMATCH" });
    expect(
      acceptBrowserCheckpoint(base, {
        ...base,
        homeId: "home-2",
        checkpointVersion: 10,
      }),
    ).toEqual({ accepted: false, reason: "HOME_MISMATCH" });
    expect(
      acceptBrowserCheckpoint(base, {
        ...base,
        profileKey: "profile-2",
        checkpointVersion: 10,
      }),
    ).toEqual({ accepted: false, reason: "PROFILE_MISMATCH" });
  });
});

describe("screen lease", () => {
  test("bot acquisition is single-actor and renews for the same bot", () => {
    const initial = createScreenLeaseState();
    const held = acquireBot(initial, "bot-a", 1_000);
    expect(held.actor).toEqual({ kind: "bot", botId: "bot-a" });
    expect(held.revision).toBe(1);

    const renewed = acquireBot(held, "bot-a", 2_000);
    expect(renewed.acquiredAt).toBe(1_000);
    expect(renewed.lastActivityAt).toBe(2_000);

    expect(() => acquireBot(held, "bot-b", 2_000)).toThrow(/Another Bot currently controls/);
    expect(() => assertBotScreenAction(held, "bot-b", 2_000)).toThrow(
      /Another Bot currently controls/,
    );
    expect(() => assertBotScreenAction(initial, "bot-a", 2_000)).toThrow(/does not hold/);
  });

  test("user takeover blocks bots until release and requires re-observation", () => {
    const botHeld = acquireBot(createScreenLeaseState(), "bot-a", 1_000);
    const userHeld = takeOverByUser(botHeld, "user-1", 2_000);
    expect(userHeld.actor).toEqual({ kind: "user", userId: "user-1" });
    expect(userHeld.mustReobserve).toEqual(["bot-a"]);
    expect(() => acquireBot(userHeld, "bot-a", 3_000)).toThrow(/user currently controls/);
    expect(() => assertBotScreenAction(userHeld, "bot-a", 3_000)).toThrow(
      /user currently controls/,
    );

    const released = releaseUser(userHeld);
    expect(released.actor).toBeNull();
    expect(released.mustReobserve).toContain("bot-a");
    expect(() => assertBotScreenAction(userHeld, "bot-a", 3_000)).toThrow(
      /user currently controls/,
    );

    const reacquired = acquireBot(released, "bot-a", 4_000);
    expect(() => assertBotScreenAction(reacquired, "bot-a", 4_000)).toThrow(
      /Observe the screen before acting again/,
    );

    const reobserved = markBotReobserved(reacquired, "bot-a");
    expect(reobserved.mustReobserve).toEqual([]);
    const acted = assertBotScreenAction(reobserved, "bot-a", 5_000);
    expect(acted.lastActivityAt).toBe(5_000);
  });

  test("idle user lease expires after 60 seconds and renewUser keeps it active", () => {
    const userHeld = takeOverByUser(createScreenLeaseState(), "user-1", 1_000);
    expect(expireIdleUser(userHeld, 60_999).actor).toEqual({ kind: "user", userId: "user-1" });

    const renewed = renewUser(userHeld, 30_000, "user-1");
    expect(renewed.lastActivityAt).toBe(30_000);
    expect(expireIdleUser(renewed, 89_999).actor).toEqual({ kind: "user", userId: "user-1" });

    const expired = expireIdleUser(renewed, 90_000);
    expect(expired.actor).toBeNull();
    expect(expired.acquiredAt).toBeNull();
    expect(expired.lastActivityAt).toBeNull();
    expect(expireIdleUser(createScreenLeaseState(), 90_000)).toEqual(createScreenLeaseState());
    expect(() => renewUser(userHeld, 45_000, "user-2")).toThrow(/different user/);
    expect(() => releaseUser(acquireBot(createScreenLeaseState(), "bot-a", 1_000))).toThrow(
      /Bot holds/,
    );
  });
});

describe("computer home store", () => {
  test("roundtrips checkpoints under hashed filenames and validates ids", async () => {
    const directory = await createTempDir("amble-computer-home-", { cleanup: "manual" });
    directories.push(directory);
    const store = createComputerHomeStore(directory);
    const checkpoint = makeCheckpoint({ generation: 3 });

    expect(await store.load("home-1")).toBeNull();
    await store.save("home-1", checkpoint);
    expect(await store.load("home-1")).toEqual(checkpoint);
    await store.save("home-1", makeCheckpoint({ generation: 4 }));
    expect((await store.load("home-1"))?.generation).toBe(4);

    const files = await readdir(directory);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^[0-9a-f]{64}\.json$/);
    expect(files[0]).not.toContain("home-1");

    await expect(store.save("home-2", checkpoint)).rejects.toMatchObject({
      code: "HOME_MISMATCH",
    });
    await expect(store.load("")).rejects.toMatchObject({ code: "INVALID_HOME_ID" });

    await store.remove("home-1");
    expect(await store.load("home-1")).toBeNull();
  });

  test("load ignores corrupt or mismatched files", async () => {
    const directory = await createTempDir("amble-computer-home-", { cleanup: "manual" });
    directories.push(directory);
    const store = createComputerHomeStore(directory);
    await store.save("home-1", makeCheckpoint());
    const [name] = await readdir(directory);
    const filePath = path.join(directory, name!);
    await rm(filePath);
    expect(await store.load("home-1")).toBeNull();
  });
});
