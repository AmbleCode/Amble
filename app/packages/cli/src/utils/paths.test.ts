import { userInfo } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shortenHomePath } from "./paths.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("shortenHomePath", () => {
  it("uses the system home directory when HOME is unset", () => {
    vi.stubEnv("HOME", "");
    expect(shortenHomePath(join(userInfo().homedir, "project"))).toMatch(/^~[\\/]project$/);
  });

  it("shortens only the home directory and what is inside it", () => {
    expect(shortenHomePath("/home/ada", "/home/ada")).toBe("~");
    expect(shortenHomePath("/home/ada/app", "/home/ada/")).toBe("~/app");
    expect(shortenHomePath("/home/adam/app", "/home/ada")).toBe("/home/adam/app");
  });
});
