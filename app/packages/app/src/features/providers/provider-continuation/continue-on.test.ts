import { describe, expect, test } from "vitest";
import { AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES as HOST } from "@getpaseo/protocol/errors";
import {
  CONTINUE_CLIENT_CODES,
  continueErrorCode,
  explainBlockedPlan,
  explainContinueError,
  planContinue,
} from "./continue-on";

const base = {
  capabilitySupported: true,
  current: { provider: "claude", model: "opus" },
  target: { provider: "codex", model: "gpt-5" },
  busy: false,
};

describe("planContinue", () => {
  test("is ready when supported, different, idle", () => {
    expect(planContinue(base)).toEqual({
      status: "ready",
      target: { provider: "codex", model: "gpt-5" },
    });
  });

  test("omits an empty model so the host uses the provider default", () => {
    expect(planContinue({ ...base, target: { provider: "codex", model: "  " } })).toEqual({
      status: "ready",
      target: { provider: "codex" },
    });
    expect(planContinue({ ...base, target: { provider: "codex" } })).toEqual({
      status: "ready",
      target: { provider: "codex" },
    });
  });

  test("an unsupported host wins over everything else", () => {
    expect(
      planContinue({
        ...base,
        capabilitySupported: false,
        target: { provider: "claude" },
        busy: true,
      }),
    ).toEqual({ status: "unsupported-host" });
  });

  test("the same provider is refused, even when the model differs", () => {
    expect(planContinue({ ...base, target: { provider: "claude", model: "sonnet" } })).toEqual({
      status: "same-provider",
    });
    expect(planContinue({ ...base, target: { provider: "claude" }, busy: true })).toEqual({
      status: "same-provider",
    });
  });

  test("a busy chat is refused", () => {
    expect(planContinue({ ...base, busy: true })).toEqual({ status: "busy" });
  });
});

describe("explainContinueError", () => {
  test("states what happened and the next step for each host code", () => {
    expect(explainContinueError(HOST.BUSY)).toBe(
      "Wait for the current reply to finish, then switch.",
    );
    expect(explainContinueError(HOST.SAME_PROVIDER)).toMatch(/already on that provider/);
    expect(explainContinueError(HOST.PROVIDER_UNAVAILABLE)).toMatch(
      /isn't available.*pick another/,
    );
    expect(explainContinueError(HOST.PROVIDER_UNAVAILABLE)).toContain(HOST.PROVIDER_UNAVAILABLE);
    expect(explainContinueError(HOST.MODE_UNMAPPED)).toMatch(
      /could not verify a compatible permission mode/,
    );
    expect(explainContinueError(HOST.MODE_UNMAPPED)).toContain(HOST.MODE_UNMAPPED);
  });

  test("shows the host's reason for refusing an unclassified source mode", () => {
    const detail =
      "Amble could not verify the approval restrictions for this chat’s “main-coding” mode.";
    const error = Object.assign(new Error(`${HOST.MODE_UNMAPPED}: ${detail}`), {
      code: HOST.MODE_UNMAPPED,
    });
    expect(explainContinueError(error)).toBe(`${detail} (${HOST.MODE_UNMAPPED})`);
  });

  test("reads the code from a thrown error's code or its prefixed message", () => {
    expect(explainContinueError(Object.assign(new Error("x"), { code: HOST.BUSY }))).toBe(
      explainContinueError(HOST.BUSY),
    );
    expect(explainContinueError(new Error(`${HOST.BUSY}: Wait for the current reply.`))).toBe(
      explainContinueError(HOST.BUSY),
    );
  });

  test("tells the person to update an old host", () => {
    const error = Object.assign(new Error("PROVIDER_CONTINUATION_UNAVAILABLE: Update the host."), {
      code: CONTINUE_CLIENT_CODES.UNAVAILABLE,
    });
    expect(explainContinueError(error)).toMatch(/Update the host/);
    expect(continueErrorCode(error)).toBe("PROVIDER_CONTINUATION_UNAVAILABLE");
  });

  test("a lost connection does not claim the chat stayed put", () => {
    const text = explainContinueError({ code: "DAEMON_REQUEST_TIMEOUT" });
    expect(text).toMatch(/did not confirm/);
    expect(text).not.toMatch(/still on its current provider/);
    expect(continueErrorCode({ code: "DAEMON_CONNECTION_LOST" })).toBe(
      CONTINUE_CLIENT_CODES.CONNECTION,
    );
  });

  test("unknown errors keep the chat on its provider and carry a code", () => {
    for (const unknown of [new Error("boom"), null, undefined, 42, {}]) {
      const text = explainContinueError(unknown);
      expect(text).toMatch(/still on its current provider/);
      expect(text).toContain(CONTINUE_CLIENT_CODES.FAILED);
    }
    expect(explainContinueError(new Error("SOMETHING_ELSE: nope"))).toContain("SOMETHING_ELSE");
  });

  test("blocked plans reuse the same wording", () => {
    expect(explainBlockedPlan("busy")).toBe(explainContinueError(HOST.BUSY));
    expect(explainBlockedPlan("same-provider")).toBe(explainContinueError(HOST.SAME_PROVIDER));
    expect(explainBlockedPlan("unsupported-host")).toMatch(/Update the host/);
  });
});
