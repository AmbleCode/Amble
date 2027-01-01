import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { PROFILE_MIGRATION_RECORD, moveDesktopProfile } from "./profile-rename.js";

describe("desktop profile move", () => {
  let root: string;
  let previous: string;
  let target: string;
  const write = (folder: string, name: string, value: string) => {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), value);
  };
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "amble-profile-move-"));
    previous = path.join(root, "Lyre Foundation");
    target = path.join(root, "Amble Desktop");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const signedInProfile = () => {
    write(previous, "Local State", "key");
    write(previous, "account-session.enc", "session");
    write(previous, "Partitions/tab/Network/Cookies", "cookies");
    write(previous, "Partitions/tab/Cache/entry", "rebuilt");
    write(previous, "lockfile", "");
  };

  test("a fresh install uses the Amble folder", () => {
    expect(moveDesktopProfile(previous, target)).toMatchObject({
      outcome: "fresh",
      userDataPath: target,
    });
  });

  test("stays on the Amble folder after an earlier release has run in between", () => {
    moveDesktopProfile(previous, target);
    write(previous, "Local State", "made by 0.2.9");
    expect(moveDesktopProfile(previous, target)).toMatchObject({
      outcome: "already",
      userDataPath: target,
    });
  });

  test("copies sign-ins and settings, skips caches and leaves the old folder as it was", () => {
    signedInProfile();
    expect(moveDesktopProfile(previous, target)).toMatchObject({
      outcome: "migrated",
      userDataPath: target,
      files: 3,
    });
    expect(readFileSync(path.join(target, "account-session.enc"), "utf8")).toBe("session");
    expect(readFileSync(path.join(target, "Partitions/tab/Network/Cookies"), "utf8")).toBe(
      "cookies",
    );
    expect(existsSync(path.join(target, "Partitions/tab/Cache"))).toBe(false);
    expect(existsSync(path.join(previous, "Partitions/tab/Cache/entry"))).toBe(true);
    expect(existsSync(path.join(previous, PROFILE_MIGRATION_RECORD))).toBe(false);
    expect(moveDesktopProfile(previous, target)).toMatchObject({ outcome: "already" });
  });

  test("keeps the old profile when copying stops, then finishes on the next run", () => {
    signedInProfile();
    const stopped = moveDesktopProfile(previous, target, () => {
      throw new Error("no space left");
    });
    expect(stopped).toMatchObject({ outcome: "failed", userDataPath: previous });
    expect(readdirSync(root)).toEqual(["Lyre Foundation"]);
    write(root, "Amble Desktop.migrating-999999999/half", "x");
    expect(moveDesktopProfile(previous, target)).toMatchObject({ outcome: "migrated" });
    expect(readdirSync(root).sort()).toEqual(["Amble Desktop", "Lyre Foundation"]);
  });

  test("keeps the old profile when a copy does not match", () => {
    signedInProfile();
    const result = moveDesktopProfile(previous, target, (file) => writeFileSync(file, "damaged"));
    expect(result).toMatchObject({ outcome: "failed", userDataPath: previous });
    expect(existsSync(target)).toBe(false);
  });

  test("copies a person's folder that only shares a cache's name", () => {
    signedInProfile();
    write(previous, "extensions/vscodium/data/logs/notes", "mine");
    expect(moveDesktopProfile(previous, target)).toMatchObject({ outcome: "migrated" });
    expect(readFileSync(path.join(target, "extensions/vscodium/data/logs/notes"), "utf8")).toBe(
      "mine",
    );
  });

  test("does not replace a folder it did not make", () => {
    signedInProfile();
    write(target, "other", "x");
    expect(moveDesktopProfile(previous, target)).toMatchObject({
      outcome: "both-present",
      userDataPath: previous,
    });
    expect(readdirSync(target)).toEqual(["other"]);
  });
});
