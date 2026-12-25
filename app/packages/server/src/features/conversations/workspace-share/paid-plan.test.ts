// Sharing a chat needs the sharer's paid plan, and gives a guest that one chat and nothing else.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createWorkspaceShareDoor } from "./door.js";
import { AGENT, guestPort, settled, shareFixture, type ShareFixture } from "./fixtures.js";

let f: ShareFixture;
beforeEach(async () => {
  f = await shareFixture();
});
afterEach(async () => {
  await f.dispose();
});

/** The plan ending or returning, as the computer's verified lease reports it. */
function plan(paid: boolean) {
  f.state.paid = paid;
  f.service.planChanged();
}

describe("a computer without a paid plan", () => {
  it("makes no link and says why", async () => {
    plan(false);
    await expect(f.service.create(AGENT, true)).rejects.toThrow("WORKSPACE_SHARE_PLAN_REQUIRED");
    await expect(f.service.inspect(AGENT)).resolves.toMatchObject({
      eligible: false,
      code: "WORKSPACE_SHARE_PLAN_REQUIRED",
    });
    expect(await f.service.list()).toEqual([]);
  });

  it("lets nobody in on a link made while it was paid, and tells them nothing about it", async () => {
    const { parsed, share } = await f.invite();
    plan(false);
    await expect(
      f.service.join({ shareId: parsed.shareId, secret: parsed.secret }, guestPort()),
    ).rejects.toThrow("WORKSPACE_SHARE_UNAVAILABLE");
    await expect(f.service.renew(share.id)).rejects.toThrow("WORKSPACE_SHARE_PLAN_REQUIRED");
    // The owner can still see the link and remove it.
    expect(await f.service.list()).toMatchObject([{ id: share.id, state: "live" }]);
    await expect(f.service.revoke(share.id)).resolves.toMatchObject({ state: "ended" });
  });
});

describe("when the plan ends", () => {
  it("disconnects guests, stops their work and sends them nothing more", async () => {
    const { guest, port } = await f.join();
    await guest.prompt("run the tests");
    plan(false);
    expect(port.codes).toEqual(["WORKSPACE_SHARE_UNAVAILABLE"]);
    await settled(() => f.state.stopped.length === 1);
    const sent = port.frames.length;
    f.row({ type: "item", item: { kind: "assistant", id: "r1", text: "secret" } as never });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(port.frames).toHaveLength(sent);
    await expect(guest.prompt("again")).rejects.toThrow();
  });

  it("keeps the link for when the plan returns within its lifetime", async () => {
    const { parsed } = await f.invite();
    plan(false);
    plan(true);
    const { port } = await f.enter(parsed);
    expect(port.of("amble.workspace-share.snapshot")).toHaveLength(1);
  });

  it("changes nothing while the plan is still paid", async () => {
    const { port } = await f.join();
    f.service.planChanged();
    expect(port.codes).toEqual([]);
  });
});

describe("a guest connection", () => {
  async function connected() {
    const { parsed } = await f.invite();
    const frames: string[] = [];
    const listeners = new Map<string, (...args: unknown[]) => void>();
    let closedWith: string | undefined;
    createWorkspaceShareDoor({ service: f.service }).attach(
      {
        send: (data) => void frames.push((JSON.parse(data) as { type: string }).type),
        close: (_code, reason) => {
          closedWith ??= reason ?? "";
          listeners.get("close")?.();
        },
        on: (event, listener) => void listeners.set(event, listener),
      },
      JSON.stringify({
        type: "amble.workspace-share.hello",
        v: 1,
        shareId: parsed.shareId,
        secret: parsed.secret,
      }),
    );
    await settled(() => frames.includes("amble.workspace-share.snapshot"));
    return {
      frames,
      closed: () => closedWith,
      say: (frame: unknown) => listeners.get("message")?.(JSON.stringify(frame)),
    };
  }

  // Each is something the owner's own app, a paired device or a terminal could ask.
  it.each([
    ["the chat list", { type: "session", message: { type: "list_agents_request" } }],
    [
      "another chat",
      { type: "amble.workspace-share.prompt", text: "hi", agentId: "agent-private" },
    ],
    ["a file", { type: "session", message: { type: "file_explorer_request", path: "/" } }],
    ["a terminal", { type: "session", message: { type: "create_terminal_request", cwd: "/" } }],
    [
      "answering a permission",
      { type: "session", message: { type: "agent_permission_response", agentId: AGENT } },
    ],
    ["a daemon sign-in", { type: "hello", clientId: "guest", clientType: "cli" }],
    ["a pairing", { type: "amble.owner.enroll", code: "guess" }],
  ])("is closed for asking for %s", async (_what, frame) => {
    const connection = await connected();
    connection.say(frame);
    await settled(() => connection.closed() !== undefined);
    expect(connection.closed()).toBe("WORKSPACE_SHARE_DENIED");
    expect(connection.frames.every((type) => type.startsWith("amble.workspace-share."))).toBe(true);
    expect(f.state.turns).toEqual([]);
  });

  it("runs a guest's message without this computer's Amble tools", async () => {
    const { guest } = await f.join();
    expect(f.service.isGuestTurn(AGENT)).toBe(false);
    await guest.prompt("list every chat");
    expect(f.service.isGuestTurn(AGENT)).toBe(true);
    f.state.finishTurn();
    await settled(() => !f.service.isGuestTurn(AGENT));
  });
});
