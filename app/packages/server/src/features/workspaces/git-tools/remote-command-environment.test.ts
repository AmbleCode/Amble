import { afterEach, expect, test, vi } from "vitest";
import { remoteCommandEnvironmentIdentity } from "./remote-command-environment.js";
import { resolveGitCommandEnvironment } from "../../../utils/run-git-command.js";

afterEach(() => vi.unstubAllEnvs());

test("remote proof refuses a config-only alternate file and uncleared command overrides", () => {
  for (const [key, value] of [
    ["GIT_CONFIG", "alternate-config"],
    ["GIT_CONFIG_COUNT", "0"],
    ["GIT_CONFIG_PARAMETERS", ""],
  ]) {
    expect(() => remoteCommandEnvironmentIdentity({}, () => ({ [key!]: value! }))).toThrow(
      "GIT_TOOLS_REMOTE_PUBLICATION_CONFIG_UNAVAILABLE",
    );
  }
});

test("remote proof binds allowed config roots and hashes exact normalized environment independent of entry order", () => {
  const environment = {
    GIT_CONFIG_SYSTEM: "system-config",
    GIT_CONFIG_GLOBAL: "global-config",
    GIT_CONFIG_NOSYSTEM: "1",
    HOME: "private-home",
    XDG_CONFIG_HOME: "private-xdg",
  };
  const selected = remoteCommandEnvironmentIdentity({}, () => environment);
  expect(selected).toMatch(/^[a-f0-9]{64}$/);
  expect(
    remoteCommandEnvironmentIdentity({}, () =>
      Object.fromEntries(Object.entries(environment).toReversed()),
    ),
  ).toBe(selected);
  expect(
    remoteCommandEnvironmentIdentity({}, () => ({ ...environment, GIT_CONFIG_GLOBAL: "changed" })),
  ).not.toBe(selected);
});

test("remote proof uses the actual Git normalization and permits existing service tombstones", () => {
  vi.stubEnv("GIT_CONFIG_COUNT", "2");
  vi.stubEnv("GIT_CONFIG_PARAMETERS", "inherited");
  vi.stubEnv("GIT_CONFIG", "");
  const options = { envOverlay: { GIT_CONFIG_COUNT: undefined, GIT_CONFIG_PARAMETERS: undefined } };
  expect(remoteCommandEnvironmentIdentity(options)).toBe(
    remoteCommandEnvironmentIdentity({}, () => resolveGitCommandEnvironment(options)),
  );
});
