import { describe, expect, test } from "vitest";
import { ensureHostDirectoryEnvironment, hostDirectoryEnabled } from "./host-directory-config.js";

describe("hostDirectoryEnabled", () => {
  test("treats an unset flag as enabled", () => {
    expect(hostDirectoryEnabled({})).toBe(true);
  });
  test("stays enabled for the legacy explicit true value", () => {
    expect(hostDirectoryEnabled({ AMBLE_HOST_DIRECTORY_ENABLED: "true" })).toBe(true);
    expect(hostDirectoryEnabled({ AMBLE_HOST_DIRECTORY_ENABLED: "1" })).toBe(true);
  });
  test("treats an explicit false or 0 as the operator kill switch", () => {
    expect(hostDirectoryEnabled({ AMBLE_HOST_DIRECTORY_ENABLED: "false" })).toBe(false);
    expect(hostDirectoryEnabled({ AMBLE_HOST_DIRECTORY_ENABLED: "0" })).toBe(false);
  });
});

describe("ensureHostDirectoryEnvironment", () => {
  test("seeds true only when the operator has not chosen a value", () => {
    const env: NodeJS.ProcessEnv = {};
    ensureHostDirectoryEnvironment(env);
    expect(env.AMBLE_HOST_DIRECTORY_ENABLED).toBe("true");
  });
  test("preserves an explicit kill switch", () => {
    const env: NodeJS.ProcessEnv = { AMBLE_HOST_DIRECTORY_ENABLED: "false" };
    ensureHostDirectoryEnvironment(env);
    expect(env.AMBLE_HOST_DIRECTORY_ENABLED).toBe("false");
  });
});
