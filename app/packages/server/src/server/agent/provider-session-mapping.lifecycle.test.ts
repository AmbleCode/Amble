import { describe, expect, it, vi } from "vitest";
import { wrapSessionProvider, RAW_SESSION } from "./provider-session-mapping.js";
import { StartupCleanupOwner } from "./startup-cleanup/index.js";
import type { AgentSession } from "./agent-sdk-types.js";

function rawSession(overrides: Partial<AgentSession> = {}): AgentSession {
  return { provider: "codex", id: "s", ...overrides } as unknown as AgentSession;
}

describe("saved-account wrapper lifecycle identity", () => {
  it("forwards activation and closed state", async () => {
    const activate = vi.fn(async () => {});
    const inner = rawSession({ activateAfterRegistration: activate, isClosed: () => true });
    const wrapped = wrapSessionProvider("codex-account" as never, inner);
    await wrapped.activateAfterRegistration?.();
    expect(activate).toHaveBeenCalledOnce();
    expect(wrapped.isClosed?.()).toBe(true);
    expect((wrapped as unknown as Record<symbol, unknown>)[RAW_SESSION]).toBe(inner);
  });

  it("adopts the raw startup lease through the wrapper", () => {
    const owner = new StartupCleanupOwner(() => {});
    const scope = { agentId: "a", cwd: "/w" };
    const lease = owner.launch(scope).reserve("thread");
    const closeConfirmed = vi.fn(async () => {});
    const inner = rawSession();
    lease.bind(inner, closeConfirmed);
    owner.adopt(wrapSessionProvider("codex-account" as never, inner), scope);
    owner.shutdown();
    expect(closeConfirmed).not.toHaveBeenCalled();
  });
});
