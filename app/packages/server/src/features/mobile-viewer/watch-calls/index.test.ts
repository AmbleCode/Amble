import { describe, expect, test } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import { WatchCallsSession, WatchGrantRegistry } from "./index.js";

function setup(options: { allowed?: boolean; principal?: string } = {}) {
  const sent: SessionOutboundMessage[] = [];
  const registry = new WatchGrantRegistry();
  const state = { allowed: options.allowed ?? true, principal: options.principal ?? "watch-1" };
  const session = new WatchCallsSession({
    registry,
    principal: () => state.principal,
    allowed: () => state.allowed,
    emitForSource: (message) => sent.push(message),
  });
  const ask = async (
    call: Extract<SessionInboundMessage, { type: "watch.call.request" }>["call"],
  ) => {
    await session.dispatch({ type: "watch.call.request", requestId: "r", call });
    return sent.at(-1) as Extract<SessionOutboundMessage, { type: "watch.call.response" }>;
  };
  return { session, ask, state, registry };
}

describe("WatchCallsSession", () => {
  test("ignores every other message", () => {
    const { session } = setup();
    expect(
      session.dispatch({ type: "fetch_agents_request", requestId: "r" } as SessionInboundMessage),
    ).toBe(undefined);
  });

  test("answers a grant and then its revoke", async () => {
    const { ask } = setup();
    const granted = await ask({ op: "grant", tools: ["jobs"] });
    expect(granted.payload.error).toBeNull();
    const grantId = granted.payload.grant?.grantId;
    expect(grantId).toBeTruthy();
    const revoked = await ask({ op: "revoke", grantId: grantId! });
    expect(revoked.payload).toMatchObject({ revoked: true, error: null, grant: null });
    expect((await ask({ op: "revoke", grantId: grantId! })).payload.revoked).toBe(false);
  });

  test("refuses when the owner has switched the Watch off, even mid-session", async () => {
    const { ask, state } = setup();
    state.allowed = false;
    const refused = await ask({ op: "grant", tools: ["jobs"] });
    expect(refused.payload).toMatchObject({ grant: null, error: "WATCH_CALL_DENIED" });
  });

  test("a grant is the device's own", async () => {
    const one = setup({ principal: "watch-1" });
    const granted = await one.ask({ op: "grant", tools: ["jobs"] });
    const other = new WatchCallsSession({
      registry: one.registry,
      principal: () => "watch-2",
      allowed: () => true,
      emitForSource: (message) => one.session && void message,
    });
    expect(granted.payload.grant).not.toBeNull();
    expect(one.registry.live("watch-2", granted.payload.grant!.grantId)).toBeUndefined();
    other.endAll();
    expect(one.registry.live("watch-1", granted.payload.grant!.grantId)).toBeDefined();
  });
});
