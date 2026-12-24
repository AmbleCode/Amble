import { expect, test, vi } from "vitest";
import { RemoteIdeViews, type RemoteIdeViewDeps } from "./remote-view.js";

const offer = { serverId: "studio" } as never;

function harness(overrides: Partial<RemoteIdeViewDeps> = {}) {
  const sent: Array<Record<string, unknown>> = [];
  let current = true;
  const replies: Record<string, unknown> = {
    "amble.preview.open": { token: "lease", expiresAt: Date.now() + 60_000 },
    "amble.preview.render.open": {
      type: "amble.preview.render.opened",
      renderId: "a".repeat(32),
      width: 1600,
      height: 900,
    },
  };
  const views = new RemoteIdeViews({
    connection: async () => ({ offer, credential: "secret", isCurrent: () => current }),
    ports: {
      openChannel: async () => ({
        send: async () => {},
        message: () => () => {},
        closed: () => () => {},
        close: () => {},
      }),
      exchange: async (_channel, request) => {
        const value = request as Record<string, unknown>;
        sent.push(value);
        return replies[String(value.type)] ?? { type: "amble.preview.denied" };
      },
    },
    ...overrides,
  });
  const open = () =>
    views.handle({
      action: "open",
      serverId: "studio",
      workspaceId: "w",
      width: 1600,
      height: 900,
    });
  return {
    views,
    sent,
    open,
    revoke: () => {
      current = false;
    },
  };
}

test("a computer this desktop never paired with is reported, not a raw IPC error", async () => {
  const { open } = harness({ connection: async () => undefined });
  expect(await open()).toEqual({ ok: false, code: "OWNER_REPAIR_REQUIRED" });
});

test("the saved pairing opens the IDE here and its credential never reaches the window", async () => {
  const { open, sent } = harness();
  const reply = await open();
  expect(reply).toEqual({ ok: true, value: { viewerId: expect.stringMatching(/^[a-f0-9]{32}$/) } });
  expect(sent[0]).toMatchObject({
    type: "amble.preview.open",
    credential: "secret",
    remote: { workspaceId: "w", scriptName: "amble-ide" },
  });
  expect(JSON.stringify(reply)).not.toContain("secret");
});

test("a removed pairing ends the open view", async () => {
  const { views, open, revoke } = harness();
  const reply = await open();
  const viewerId = (reply as { value: { viewerId: string } }).value.viewerId;
  revoke();
  expect(await views.handle({ action: "frame", viewerId })).toEqual({
    ok: false,
    code: "PREVIEW_ACCESS_REVOKED",
  });
});

test("malformed requests are refused before any connection is made", async () => {
  const connection = vi.fn(async () => undefined);
  const { views } = harness({ connection });
  expect(await views.handle({ action: "open", serverId: "studio" })).toEqual({
    ok: false,
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(connection).not.toHaveBeenCalled();
});
