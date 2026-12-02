import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  configureGitRepositoryDiscoveryBoundary,
  resolveGitCommandEnvironment,
} from "./run-git-command.js";

afterEach(() => {
  configureGitRepositoryDiscoveryBoundary(null);
  vi.unstubAllEnvs();
});

test("the Git environment proof includes the actual configured discovery ceiling", () => {
  const first = path.resolve("isolated-ceiling-a");
  const second = path.resolve("isolated-ceiling-b");
  configureGitRepositoryDiscoveryBoundary(first);
  expect(resolveGitCommandEnvironment().GIT_CEILING_DIRECTORIES).toBe(first);
  configureGitRepositoryDiscoveryBoundary(second);
  expect(resolveGitCommandEnvironment().GIT_CEILING_DIRECTORIES).toBe(second);
  expect(
    resolveGitCommandEnvironment({ envOverlay: { GIT_CEILING_DIRECTORIES: first } })
      .GIT_CEILING_DIRECTORIES,
  ).toBe(first);
});

test("Git proof applies overlay precedence and tombstones without mutating ambient inputs", () => {
  vi.stubEnv("GIT_CONFIG_COUNT", "2");
  vi.stubEnv("GIT_CONFIG_PARAMETERS", "ambient");
  vi.stubEnv("GIT_CONFIG_GLOBAL", "ambient-global");
  const env = resolveGitCommandEnvironment({
    env: { GIT_CONFIG_GLOBAL: "initial-global", GIT_CONFIG_COUNT: "1" },
    envOverlay: {
      GIT_CONFIG_GLOBAL: "selected-global",
      GIT_CONFIG_COUNT: undefined,
      GIT_CONFIG_PARAMETERS: undefined,
    },
  });
  expect(env.GIT_CONFIG_GLOBAL).toBe("selected-global");
  expect(env.GIT_CONFIG_COUNT).toBeUndefined();
  expect(env.GIT_CONFIG_PARAMETERS).toBeUndefined();
  expect(process.env.GIT_CONFIG_COUNT).toBe("2");
  expect(process.env.GIT_CONFIG_GLOBAL).toBe("ambient-global");
});
