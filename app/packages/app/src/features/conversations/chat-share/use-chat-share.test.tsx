/** @vitest-environment jsdom */
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { chatSharePrompt, chatShareErrorKey } from "./model";

const fixture = vi.hoisted(() => ({
  clients: {} as Record<string, unknown>,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: Object.fromEntries(
        Object.entries(fixture.clients).map(([id, client]) => [id, { client }]),
      ),
    }),
}));
import { useChatShare } from "./use-chat-share";

const summary = (id: string) => ({
  id,
  createdAt: 1,
  expiresAt: 2,
  reads: 0,
  maxReads: 25,
  lastReadAt: null,
});

function fakeHost() {
  const shares = [summary("old")];
  return {
    shares,
    listChatShares: vi.fn(async () => ({ shares: [...shares] })),
    createChatShare: vi.fn(async () => {
      shares.push(summary("new"));
      return { code: "CHAT-AAAA-BBBB-CCCC-DDDD", share: summary("new") };
    }),
    revokeChatShare: vi.fn(async (_agent: string, id: string) => {
      const index = shares.findIndex((share) => share.id === id);
      if (index >= 0) shares.splice(index, 1);
      return { revoked: true };
    }),
  };
}

beforeEach(() => {
  fixture.clients = {};
});
afterEach(() => {
  cleanup();
});

it("builds the prompt the other chat reads and maps host codes to messages", () => {
  expect(chatSharePrompt("CHAT-AAAA-BBBB-CCCC-DDDD")).toBe("Read chat CHAT-AAAA-BBBB-CCCC-DDDD");
  expect(chatShareErrorKey(new Error("CHAT_SHARE_UNAVAILABLE"))).toBe("unavailable");
  expect(chatShareErrorKey(new Error("CHAT_SHARE_LIMIT"))).toBe("limit");
  expect(chatShareErrorKey(new Error("network down"))).toBe("failed");
  expect(chatShareErrorKey("string")).toBe("failed");
});

it("lists existing shares on open but never creates one until asked", async () => {
  const host = fakeHost();
  fixture.clients.host = host;
  const hook = renderHook(() => useChatShare({ serverId: "host", agentId: "agent" }));
  await waitFor(() => expect(hook.result.current.state.shares).toHaveLength(1));
  expect(host.createChatShare).not.toHaveBeenCalled();
  expect(hook.result.current.state.code).toBeNull();
});

it("shows the code once and keeps it when another share is stopped", async () => {
  const host = fakeHost();
  fixture.clients.host = host;
  const hook = renderHook(() => useChatShare({ serverId: "host", agentId: "agent" }));
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  await act(async () => hook.result.current.create(60));
  expect(host.createChatShare).toHaveBeenCalledWith("agent", { ttlMinutes: 60, hosted: false });
  expect(hook.result.current.state.code).toBe("CHAT-AAAA-BBBB-CCCC-DDDD");
  await act(async () => hook.result.current.revoke("old"));
  expect(hook.result.current.state.code).toBe("CHAT-AAAA-BBBB-CCCC-DDDD");
  await act(async () => hook.result.current.revoke("new"));
  expect(hook.result.current.state.code).toBeNull();
  expect(hook.result.current.state.shares).toEqual([]);
});

it("reports a host failure without losing the list", async () => {
  const host = fakeHost();
  host.createChatShare.mockRejectedValueOnce(new Error("CHAT_SHARE_LIMIT"));
  fixture.clients.host = host;
  const hook = renderHook(() => useChatShare({ serverId: "host", agentId: "agent" }));
  await waitFor(() => expect(hook.result.current.state.shares).toHaveLength(1));
  await act(async () => hook.result.current.create(15));
  expect(hook.result.current.state.error).toBe("limit");
  expect(hook.result.current.state.code).toBeNull();
  expect(hook.result.current.state.shares).toHaveLength(1);
});

it("drops a late create reply after the chat changed, so a code never lands on another chat", async () => {
  const host = fakeHost();
  let release!: () => void;
  host.createChatShare.mockImplementation(
    () =>
      new Promise((done) => {
        release = () => done({ code: "CHAT-LATE-LATE-LATE-LATE", share: summary("late") });
      }),
  );
  fixture.clients.host = host;
  const hook = renderHook(
    (props: { agentId: string }) => useChatShare({ serverId: "host", agentId: props.agentId }),
    { initialProps: { agentId: "first" } },
  );
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  let pending!: Promise<void>;
  act(() => {
    pending = hook.result.current.create(60) as Promise<void>;
  });
  hook.rerender({ agentId: "second" });
  await act(async () => {
    release();
    await pending;
  });
  expect(hook.result.current.state.code).toBeNull();
});

it("asks for an encrypted hosted copy only when told to, and maps the sign-in error", async () => {
  const host = fakeHost();
  fixture.clients.host = host;
  const hook = renderHook(() => useChatShare({ serverId: "host", agentId: "agent" }));
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  await act(async () => hook.result.current.create(60));
  expect(host.createChatShare).toHaveBeenLastCalledWith("agent", { ttlMinutes: 60, hosted: false });
  host.createChatShare.mockRejectedValueOnce(new Error("CHAT_SHARE_SIGN_IN_REQUIRED"));
  await act(async () => hook.result.current.create(60, true));
  expect(host.createChatShare).toHaveBeenLastCalledWith("agent", { ttlMinutes: 60, hosted: true });
  expect(hook.result.current.state.error).toBe("signIn");
  expect(chatShareErrorKey(new Error("CHAT_SHARE_SIGN_IN_REQUIRED"))).toBe("signIn");
});
