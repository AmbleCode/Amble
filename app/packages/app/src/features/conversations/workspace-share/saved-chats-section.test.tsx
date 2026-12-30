/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import type { SavedSharedChat } from "./saved-chats";

const fixture = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  openChat: vi.fn(),
  join: { onJoined: null as null | ((chat: unknown) => void) },
}));

const en = sharedChatResources.en;
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const found = (sharedChatResources.en as Record<string, string>)[
        key.replace("sharedChat.", "")
      ];
      return found ?? key;
    },
  }),
}));
// Saved chats are device storage. No computer runtime is mocked: the section must not need one.
vi.mock("./guest-ports", () => ({
  savedChats: { list: fixture.list },
  liveChats: { leave: fixture.remove },
}));
vi.mock("./intake", () => ({
  takePendingLink: () => null,
  useOpenJoinedChat: () => fixture.openChat,
}));
vi.mock("./join-modal", () => ({
  JoinSharedChatModal: ({
    visible,
    onJoined,
  }: {
    visible: boolean;
    onJoined: (chat: unknown) => void;
  }) => {
    fixture.join.onJoined = onJoined;
    return visible ? <div data-testid="join-modal" /> : null;
  },
}));
vi.mock("@/runtime/host-runtime", () => {
  throw new Error("Shared chats settings must not read a computer");
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: React.PropsWithChildren<{ onPress?: () => void; testID?: string }>) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/styles/settings", () => ({ settingsStyles: { card: {} } }));
vi.mock("./styles", () => ({
  sharedChatStyles: { content: {}, card: {}, label: {}, body: {}, error: {}, actions: {} },
}));

const relay = {
  serverId: "host-1",
  daemonPublicKeyB64: "a".repeat(43) + "=",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const chat = (shareId: string, extra: Partial<SavedSharedChat> = {}): SavedSharedChat => ({
  shareId,
  secret: "s".repeat(43),
  relay,
  workspaceLabel: "Storefront",
  title: `Chat ${shareId}`,
  expiresAt: Date.now() + 3_600_000,
  ...extra,
});

beforeEach(() => {
  fixture.list.mockReset().mockResolvedValue([]);
  fixture.remove.mockReset().mockResolvedValue(undefined);
  fixture.openChat.mockReset();
});
afterEach(cleanup);

async function renderSection() {
  const { SharedChatsSection } = await import("./saved-chats-section");
  return render(<SharedChatsSection />);
}

it("says there are none yet, instead of a bare heading", async () => {
  const view = await renderSection();
  await waitFor(() => expect(view.getByTestId("shared-chats-empty")).toBeTruthy());
  expect(view.getByText(en.empty)).toBeTruthy();
  expect(en.empty).toBe("No shared chats yet. Join one with a link.");
  // The section is named within the Shared page.
  expect(view.getByRole("heading").textContent).toBe(en.sectionTitle);
  // The old welcome-screen label is not a heading here either.
  expect(view.queryByText(en.saved)).toBeNull();
});

it("lists saved chats with their ended and expired states and no empty state", async () => {
  fixture.list.mockResolvedValue([
    chat("live"),
    chat("gone", { ended: "ended" }),
    chat("late", { ended: "expired" }),
  ]);
  const view = await renderSection();
  await waitFor(() => expect(view.getByText("Chat live")).toBeTruthy());
  expect(view.getByText("Storefront")).toBeTruthy();
  expect(view.getByText(en.endedTitle)).toBeTruthy();
  expect(view.getByText(en.expiredTitle)).toBeTruthy();
  expect(view.queryByTestId("shared-chats-empty")).toBeNull();
});

it("opens the chosen chat", async () => {
  const live = chat("live");
  fixture.list.mockResolvedValue([live, chat("other")]);
  const view = await renderSection();
  await waitFor(() => expect(view.getByTestId("saved-shared-chat-open-live")).toBeTruthy());
  fireEvent.click(view.getByTestId("saved-shared-chat-open-live"));
  expect(fixture.openChat).toHaveBeenCalledExactlyOnceWith(live);
});

it("removes a chat from this device and shows the empty state when none are left", async () => {
  fixture.list.mockResolvedValueOnce([chat("live")]).mockResolvedValue([]);
  const view = await renderSection();
  await waitFor(() => expect(view.getByTestId("saved-shared-chat-remove-live")).toBeTruthy());
  fireEvent.click(view.getByTestId("saved-shared-chat-remove-live"));
  await waitFor(() => expect(view.getByTestId("shared-chats-empty")).toBeTruthy());
  expect(fixture.remove).toHaveBeenCalledExactlyOnceWith("live");
  expect(view.queryByText("Chat live")).toBeNull();
});

it("opens the join dialog and opens the chat just joined", async () => {
  const view = await renderSection();
  await waitFor(() => expect(view.getByTestId("shared-chats-join")).toBeTruthy());
  expect(view.queryByTestId("join-modal")).toBeNull();
  fireEvent.click(view.getByTestId("shared-chats-join"));
  expect(view.getByTestId("join-modal")).toBeTruthy();
  const joined = chat("new");
  fixture.list.mockResolvedValue([joined]);
  React.act(() => fixture.join.onJoined?.(joined));
  expect(fixture.openChat).toHaveBeenCalledExactlyOnceWith(joined);
  await waitFor(() => expect(view.queryByTestId("join-modal")).toBeNull());
});

it("says when the chats cannot be read, and reads them again on retry", async () => {
  fixture.list.mockRejectedValueOnce(new Error("locked")).mockResolvedValue([chat("live")]);
  const view = await renderSection();
  expect(view.getByTestId("shared-chats-loading")).toBeTruthy();
  await waitFor(() => expect(view.getByTestId("shared-chats-error")).toBeTruthy());
  expect(view.queryByTestId("shared-chats-empty")).toBeNull();
  // Joining stays possible while the saved list cannot be read.
  expect(view.getByTestId("shared-chats-join")).toBeTruthy();
  fireEvent.click(view.getByTestId("shared-chats-retry"));
  await waitFor(() => expect(view.getByText("Chat live")).toBeTruthy());
  expect(view.queryByTestId("shared-chats-error")).toBeNull();
});
