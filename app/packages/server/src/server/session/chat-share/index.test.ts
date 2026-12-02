import { expect, it, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { createChatShareService } from "../../../features/conversations/chat-share/index.js";
import { createChatShareSessionHandler } from "./index.js";

function setup(options: { principal?: string | null; withService?: boolean } = {}) {
  const sent: SessionOutboundMessage[] = [];
  let active = true;
  const readSource = vi.fn(async () => ({ title: "Chat", rows: [] }));
  const service = createChatShareService({
    readSource,
    readerCurrent: () => true,
    creatorCurrent: () => true,
  });
  const handle = createChatShareSessionHandler({
    service: options.withService === false ? undefined : service,
    emit: (message) => sent.push(message),
    active: () => active,
    createdBy: () => options.principal ?? null,
  });
  const send = async (message: unknown) => {
    await handle(message as SessionInboundMessage);
    return sent.at(-1);
  };
  return { sent, service, send, close: () => (active = false), readSource };
}

it("creates, lists and revokes, returning the code only from create", async () => {
  const h = setup({ principal: "device-1" });
  const created = await h.send({ type: "chat.share.create.request", requestId: "1", agentId: "a" });
  expect(created).toMatchObject({
    type: "chat.share.create.response",
    payload: { requestId: "1", agentId: "a", error: null },
  });
  const payload = (
    created as Extract<SessionOutboundMessage, { type: "chat.share.create.response" }>
  ).payload;
  expect(payload.code).toMatch(/^CHAT(?:-[0-9A-Z]{4}){4}$/u);
  const listed = await h.send({
    type: "chat.share.list_shares.request",
    requestId: "2",
    agentId: "a",
  });
  expect(JSON.stringify(listed)).not.toContain(payload.code!.slice(5));
  expect(listed).toMatchObject({ payload: { shares: [{ id: payload.share!.id }] } });
  expect(
    await h.send({
      type: "chat.share.revoke.request",
      requestId: "3",
      agentId: "other",
      shareId: payload.share!.id,
    }),
  ).toMatchObject({ payload: { revoked: false } });
  expect(
    await h.send({
      type: "chat.share.revoke.request",
      requestId: "4",
      agentId: "a",
      shareId: payload.share!.id,
    }),
  ).toMatchObject({ payload: { revoked: true } });
});

it("records the connection's principal so revoking that device ends its shares", async () => {
  const h = setup({ principal: "device-1" });
  await h.send({ type: "chat.share.create.request", requestId: "1", agentId: "a" });
  expect(h.service.store.revokeCreator("device-1")).toBe(1);
  expect(h.service.list("a")).toEqual([]);
});

it("returns a code, not host detail, when the chat cannot be shared or there is no service", async () => {
  const unreadable = setup();
  unreadable.readSource.mockResolvedValue(null as never);
  expect(
    await unreadable.send({ type: "chat.share.create.request", requestId: "1", agentId: "gone" }),
  ).toMatchObject({ payload: { code: null, share: null, error: "CHAT_SHARE_UNAVAILABLE" } });
  const none = setup({ withService: false });
  expect(
    await none.send({ type: "chat.share.create.request", requestId: "2", agentId: "a" }),
  ).toMatchObject({ payload: { error: "CHAT_SHARE_UNAVAILABLE" } });
});

it("stays silent after the connection closes and ignores unrelated messages", async () => {
  const h = setup();
  h.close();
  await h.send({ type: "chat.share.list_shares.request", requestId: "1", agentId: "a" });
  expect(h.sent).toEqual([]);
  expect(
    createChatShareSessionHandler({ emit: vi.fn(), active: () => true, createdBy: () => null })({
      type: "ping",
    } as unknown as SessionInboundMessage),
  ).toBeUndefined();
});

it("only keeps a hosted copy when asked, and reports a sign-in requirement as a code", async () => {
  const sent: SessionOutboundMessage[] = [];
  const upload = vi.fn(async () => ({ createdAt: 1, expiresAt: 3_600_001 }));
  const hosted = {
    configured: () => true,
    signedIn: () => false,
    upload,
    list: vi.fn(async () => []),
    revoke: vi.fn(async () => true),
    redeem: vi.fn(),
  };
  const service = createChatShareService({
    readSource: async () => ({ title: "Chat", rows: [] }),
    readerCurrent: () => true,
    creatorCurrent: () => true,
    hosted: hosted as never,
  });
  const handle = createChatShareSessionHandler({
    service,
    emit: (message) => sent.push(message),
    active: () => true,
    createdBy: () => null,
  });
  await handle({
    type: "chat.share.create.request",
    requestId: "1",
    agentId: "a",
    hosted: true,
  } as SessionInboundMessage);
  expect(sent.at(-1)).toMatchObject({
    payload: { code: null, share: null, error: "CHAT_SHARE_SIGN_IN_REQUIRED" },
  });
  expect(upload).not.toHaveBeenCalled();
  await handle({
    type: "chat.share.create.request",
    requestId: "2",
    agentId: "a",
  } as SessionInboundMessage);
  expect(sent.at(-1)).toMatchObject({ payload: { error: null } });
  expect(upload).not.toHaveBeenCalled();
});
