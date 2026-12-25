import { describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../../../test-utils/test-logger.js";
import type { V2Api } from "./api.js";
import { V2Safety } from "./safety.js";

const config = {
  provider: "opencode",
  cwd: "/project",
  model: "opencode-go/model",
  modeId: "build",
};
const settings = {
  env: {
    AMBLE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
    AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
    OPENCODE_API_KEY: "fixture-secret-key",
  },
};
const build = { id: "build", hidden: false, mode: "primary" };

/** Like OpenCode 2.4.1: a cold location lists nothing until its plugins have loaded. */
function location(options: { coldPolls?: number; agent?: object; failure?: Error } = {}) {
  let polls = 0;
  const loaded = () => polls > (options.coldPolls ?? 0);
  return {
    plugin: {
      list: async () => {
        polls += 1;
        return { data: loaded() ? [{ id: "config" }] : [] };
      },
    },
    agent: {
      list: async () => {
        if (options.failure) throw options.failure;
        return { data: loaded() ? [options.agent ?? build] : [] };
      },
    },
    model: { default: async () => ({ data: null }) },
  } as unknown as V2Api;
}

function safety() {
  const logger = createTestLogger();
  const warn = vi.spyOn(logger, "warn");
  return { warn, safety: new V2Safety(settings, { logger }) };
}

/** AbortSignal.timeout on the fake clock. */
function timerSignal(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

describe("OpenCode selection check", () => {
  test("waits for a cold location instead of reporting a mismatch", async () => {
    const { safety: check, warn } = safety();
    await expect(
      check.assertSelection(location({ coldPolls: 3 }), config),
    ).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  test("still refuses a role from another provider once the location has loaded", async () => {
    const { safety: check, warn } = safety();
    const agent = { ...build, model: { providerID: "other", id: "model" } };
    await expect(
      check.assertSelection(location({ coldPolls: 2, agent }), config),
    ).rejects.toMatchObject({
      message: expect.stringContaining("OPENCODE_ACCOUNT_SERVICE_MISMATCH"),
      cause: expect.objectContaining({
        message: 'role "build" uses provider "other", not "opencode-go"',
      }),
    });
    expect(warn).toHaveBeenCalledOnce();
  });

  test("still refuses a model from another provider", async () => {
    const { safety: check } = safety();
    await expect(
      check.assertSelection(location(), { ...config, model: "other/model" }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_SERVICE_MISMATCH");
  });

  test("keeps and logs the underlying error without the key", async () => {
    const { safety: check, warn } = safety();
    const failure = new Error("agent.list failed for fixture-secret-key");
    await expect(check.assertSelection(location({ failure }), config)).rejects.toMatchObject({
      message: expect.stringContaining("OPENCODE_ACCOUNT_RUNTIME_FAILED"),
      cause: failure,
    });
    expect(warn).toHaveBeenCalledWith(
      { error: "Error: agent.list failed for [redacted]" },
      "OpenCode role and model could not be checked",
    );
  });

  test("gives up on a location that never loads, within a bound", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(timerSignal);
    try {
      const { safety: check } = safety();
      const result = expect(
        check.assertSelection(location({ coldPolls: Infinity }), config),
      ).rejects.toMatchObject({
        message: expect.stringContaining("OPENCODE_ACCOUNT_RUNTIME_FAILED"),
        cause: expect.objectContaining({ name: "OpenCodeLocationReadyTimeoutError" }),
      });
      await vi.advanceTimersByTimeAsync(31_000);
      await result;
    } finally {
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });
});
