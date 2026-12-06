import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { page, userEvent } from "vitest/browser";
import { encodeWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import { JoinSharedChatModal } from "./join-modal";
import type { SavedSharedChat } from "./saved-chats";

// The global native-icon stub is empty; render the matching web glyphs.
vi.mock("lucide-react-native", async () => await import("lucide-react"));

const fixture = vi.hoisted(() => ({ compact: false, join: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => fixture.compact,
}));
// The real join opens a connection; every check here is about what the dialog asks of it.
vi.mock("./guest-controller", () => ({ joinSharedChat: fixture.join }));
vi.mock("./guest-ports", () => ({ guestPorts: { ports: true }, savedChats: { chats: true } }));
vi.mock("react-native-safe-area-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-safe-area-context")>()),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: ((theme: typeof lightTheme) => Record<string, unknown>) | object) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(lightTheme)[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof lightTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
  };
});

const relay = {
  serverId: "host-1",
  daemonPublicKeyB64: "a".repeat(43) + "=",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const validLink = () =>
  encodeWorkspaceShareLink({
    shareId: "share",
    secret: "s".repeat(43),
    expiresAt: Date.now() + 3_600_000,
    relay,
  });
const saved: SavedSharedChat = {
  shareId: "share",
  secret: "s".repeat(43),
  relay,
  workspaceLabel: "Storefront",
  title: "Fix checkout",
  expiresAt: Date.now() + 3_600_000,
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const onClose = vi.fn();
const onCancel = vi.fn();
const onJoined = vi.fn();

function Harness({ initialLink }: { initialLink?: string }) {
  const height = window.innerHeight;
  const style = React.useMemo(() => ({ height }), [height]);
  return (
    <GestureHandlerRootView style={style}>
      <BottomSheetModalProvider>
        <JoinSharedChatModal
          visible
          initialLink={initialLink}
          onClose={onClose}
          onCancel={onCancel}
          onJoined={onJoined}
        />
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

async function open(width: number, initialLink?: string) {
  await page.viewport(width, 900);
  // The browser runner replaces the native bottom-sheet presenter with null, so the phone
  // sheet itself needs an installed-device check; the narrow width is covered as the dialog.
  fixture.compact = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness initialLink={initialLink} />));
  await expect.element(page.getByTestId("shared-chat-join-modal")).toBeVisible();
}

beforeEach(() => {
  fixture.join.mockReset();
  onClose.mockReset();
  onCancel.mockReset();
  onJoined.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

const joinButton = () => page.getByTestId("shared-chat-join");
const linkInput = () => page.getByTestId("shared-chat-join-input");
const nameInput = () => page.getByTestId("shared-chat-name-input");

function inputValue(testID: string): string {
  const found = document.querySelector(`[data-testid="${testID}"]`);
  if (!(found instanceof HTMLInputElement || found instanceof HTMLTextAreaElement)) {
    throw new Error(`No input ${testID}`);
  }
  return found.value;
}

describe.each([1200, 360])("Join a shared chat dialog at %ipx", (width) => {
  test("opens with focus in the link box, Join off and nothing joined", async () => {
    await open(width);
    await expect.element(page.getByText("Join a shared chat")).toBeVisible();
    await expect.element(page.getByText("Paste the link you were sent.")).toBeVisible();
    await expect.element(linkInput()).toHaveFocus();
    await expect.element(joinButton()).toBeDisabled();
    expect(fixture.join).not.toHaveBeenCalled();
    // The dialog fits the screen, the buttons included.
    const rect = (await joinButton().element()).getBoundingClientRect();
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
    expect(rect.width).toBeGreaterThan(0);
  });

  test("keeps Join off for text that is not a shared-chat link and says why", async () => {
    await open(width);
    await linkInput().fill("https://example.com/not-a-share");
    await expect.element(page.getByTestId("shared-chat-join-invalid")).toBeVisible();
    await expect.element(joinButton()).toBeDisabled();
    expect(fixture.join).not.toHaveBeenCalled();
  });

  test("joins once with the pasted link and name, and blocks a second press while it runs", async () => {
    let finish: (chat: SavedSharedChat) => void = () => {};
    fixture.join.mockReturnValue(new Promise<SavedSharedChat>((resolve) => (finish = resolve)));
    const link = validLink();
    await open(width);
    await linkInput().fill(link);
    await nameInput().fill("Ada");
    await expect.element(joinButton()).toBeEnabled();
    await joinButton().click();
    // Pending: the button says so and cannot be pressed again, and Cancel is held too.
    await expect.element(page.getByText("Connecting...")).toBeVisible();
    await expect.element(joinButton()).toBeDisabled();
    await expect.element(page.getByTestId("shared-chat-join-cancel")).toBeDisabled();
    expect(fixture.join).toHaveBeenCalledTimes(1);
    expect(fixture.join).toHaveBeenCalledWith({ ports: true }, { chats: true }, link, "Ada");
    expect(onJoined).not.toHaveBeenCalled();
    finish(saved);
    await vi.waitFor(() => expect(onJoined).toHaveBeenCalledExactlyOnceWith(saved));
  });

  test("shows the same sentence for a refusal and keeps what was typed", async () => {
    fixture.join.mockRejectedValue(new Error("WORKSPACE_SHARE_EXPIRED"));
    const link = validLink();
    await open(width);
    await linkInput().fill(link);
    await nameInput().fill("Ada");
    await joinButton().click();
    const error = page.getByTestId("shared-chat-join-error");
    await expect.element(error).toBeVisible();
    await expect.element(error).toHaveTextContent("expired");
    expect(onJoined).not.toHaveBeenCalled();
    expect(inputValue("shared-chat-join-input")).toBe(link);
    expect(inputValue("shared-chat-name-input")).toBe("Ada");
    await expect.element(joinButton()).toBeEnabled();
  });

  test("names the code of a failure that has no sentence of its own", async () => {
    fixture.join.mockRejectedValue(new Error("WORKSPACE_SHARE_RATE_LIMITED"));
    await open(width);
    await linkInput().fill(validLink());
    await joinButton().click();
    await expect
      .element(page.getByTestId("shared-chat-join-error"))
      .toHaveTextContent("WORKSPACE_SHARE_RATE_LIMITED");
  });

  test("a link that arrived by paste fills the box and can be joined at once", async () => {
    fixture.join.mockResolvedValue(saved);
    const link = validLink();
    await open(width, link);
    expect(inputValue("shared-chat-join-input")).toBe(link);
    await expect.element(joinButton()).toBeEnabled();
    await joinButton().click();
    await vi.waitFor(() => expect(onJoined).toHaveBeenCalledOnce());
  });

  test("Cancel goes back and Escape closes, joining nothing", async () => {
    await open(width);
    await page.getByTestId("shared-chat-join-cancel").click();
    expect(onCancel).toHaveBeenCalledOnce();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fixture.join).not.toHaveBeenCalled();
    expect(onJoined).not.toHaveBeenCalled();
  });
});
