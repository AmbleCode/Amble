/** @vitest-environment jsdom */
// SC-G0: the removed Shared chat page redirects to Settings > Shared chats; one chat still opens.
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  chat: undefined as string | undefined,
  live: { loaded: true, chats: [] as { shareId: string; state: object }[], ended: [] },
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ chat: fixture.chat }),
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
}));
vi.mock("./guest-ports", () => ({ liveChats: { start: vi.fn() } }));
vi.mock("./use-live-chats", () => ({ useLiveChats: () => fixture.live }));
vi.mock("./shared-chat-view", () => ({
  SharedChatView: ({ shareId }: { shareId: string }) => <div data-testid={`view-${shareId}`} />,
}));

afterEach(() => {
  cleanup();
  fixture.chat = undefined;
  fixture.live = { loaded: true, chats: [], ended: [] };
});

async function screen() {
  const { SharedChatScreen } = await import("./guest-screen");
  return render(<SharedChatScreen />);
}

it("redirects the old page address to Settings > Shared chats", async () => {
  const view = await screen();
  expect(view.getByTestId("redirect").getAttribute("data-href")).toBe("/settings/shared-chats");
});

it("shows a joined chat that is live", async () => {
  fixture.chat = "a";
  fixture.live = { loaded: true, chats: [{ shareId: "a", state: {} }], ended: [] };
  const view = await screen();
  expect(view.getByTestId("view-a")).toBeTruthy();
  expect(view.queryByTestId("redirect")).toBeNull();
});

it("waits for saved chats to connect before redirecting a chat address", async () => {
  fixture.chat = "a";
  fixture.live = { loaded: false, chats: [], ended: [] };
  const view = await screen();
  expect(view.queryByTestId("redirect")).toBeNull();
});

it("redirects a chat that has ended", async () => {
  fixture.chat = "gone";
  const view = await screen();
  expect(view.getByTestId("redirect")).toBeTruthy();
});
