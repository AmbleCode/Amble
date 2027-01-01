// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { removeProvidersSafely } from "./removal.js";

let dir: string;
beforeEach(() => {
  dir = createTempDirSync("copy-removal-", { cleanup: "manual" });
  mkdirSync(path.join(dir, "providers", "work"), { recursive: true });
});
afterEach(() => removeTempDirSync(dir));

const request = (options: { shows?: boolean; inUse?: boolean } = {}) => ({
  paseoHome: dir,
  providers: { work: { extends: "claude", instanceDir: true } },
  removing: ["work"],
  clientShowsDeletion: options.shows === true,
  isInUse: async () => options.inUse === true,
});
const folders = () => readdirSync(path.join(dir, "providers"));

describe("removing a provider copy", () => {
  it("refuses while a conversation uses it, for every client", async () => {
    const apply = vi.fn();

    await expect(
      removeProvidersSafely(request({ shows: true, inUse: true }), apply),
    ).rejects.toThrow("before removing it");
    expect(apply).not.toHaveBeenCalled();
    expect(folders()).toEqual(["work"]);
  });

  it("moves the folder aside for a client that does not say it is deleted", async () => {
    await removeProvidersSafely(request(), () => undefined);

    expect(folders()).toEqual([expect.stringMatching(/^work\.removed-\d+$/)]);
  });

  it("leaves the folder to the removal for a client that says so", async () => {
    await removeProvidersSafely(request({ shows: true }), () => undefined);

    expect(existsSync(path.join(dir, "providers", "work"))).toBe(true);
  });

  it("puts the folder back when the removal fails", async () => {
    await expect(
      removeProvidersSafely(request(), () => {
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    expect(folders()).toEqual(["work"]);
  });
});
