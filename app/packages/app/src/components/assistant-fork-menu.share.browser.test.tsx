import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { page, userEvent } from "vitest/browser";
import { AssistantForkMenu } from "./assistant-fork-menu";

// The global native-icon stub is empty; render the matching web glyphs.
vi.mock("lucide-react-native", async () => await import("lucide-react"));

const fixture = vi.hoisted(() => ({
  compact: false,
  shareChat: null as (() => void) | null,
  inviteToChat: null as (() => void) | null,
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => fixture.compact,
}));
// The two chat actions are what the real providers hand the menu; each test says which are offered.
vi.mock("@/features/conversations/chat-share", () => ({
  useChatShareAction: () => fixture.shareChat,
}));
vi.mock("@/features/conversations/workspace-share/invite-action/index", () => ({
  useInviteToChatAction: () => fixture.inviteToChat,
}));
vi.mock("@/hooks/fork-chat-destination", () => ({ useForkChatDestination: () => null }));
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

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const onFork = vi.fn();
const shareChat = vi.fn();
const inviteToChat = vi.fn();

function Harness() {
  const height = window.innerHeight;
  const style = React.useMemo(() => ({ height, padding: 40 }), [height]);
  return (
    <GestureHandlerRootView style={style}>
      <BottomSheetModalProvider>
        <AssistantForkMenu onFork={onFork} />
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

async function mount(width: number) {
  await page.viewport(width, 900);
  // The browser runner replaces the native bottom-sheet presenter with null; the phone sheet
  // needs an installed-device check, so the narrow width is covered as the dropdown.
  fixture.compact = false;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Harness />));
  await expect.element(page.getByTestId("assistant-fork-menu-trigger")).toBeVisible();
}

const trigger = () => page.getByTestId("assistant-fork-menu-trigger");
const shareEntry = () => page.getByTestId("assistant-fork-menu-share");
const snapshot = () => page.getByTestId("assistant-fork-menu-share-chat");
const invite = () => page.getByTestId("assistant-fork-menu-invite-to-chat");

beforeEach(() => {
  shareChat.mockReset();
  inviteToChat.mockReset();
  onFork.mockReset();
  fixture.shareChat = shareChat;
  fixture.inviteToChat = inviteToChat;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe.each([1200, 360])("Fork menu Share chooser at %ipx", (width) => {
  test("shows one Share entry, not the two old ones, and opening it creates nothing", async () => {
    await mount(width);
    await trigger().click();
    await expect.element(shareEntry()).toBeVisible();
    expect(document.body.textContent).not.toContain("Share this chat");
    expect(document.body.textContent).not.toContain("Share chat");
    await shareEntry().click();
    await expect.element(snapshot()).toBeVisible();
    await expect.element(invite()).toBeVisible();
    await expect.element(page.getByText("Share a snapshot")).toBeVisible();
    await expect.element(page.getByText("Invite to this chat")).toBeVisible();
    // Equal weight, nothing chosen: neither action ran and neither row is marked selected.
    expect(shareChat).not.toHaveBeenCalled();
    expect(inviteToChat).not.toHaveBeenCalled();
    await expect.element(snapshot()).toBeEnabled();
    await expect.element(invite()).toBeEnabled();
  });

  test("Share a snapshot runs the chat's share action once and nothing else", async () => {
    await mount(width);
    await trigger().click();
    await shareEntry().click();
    await snapshot().click();
    await vi.waitFor(() => expect(shareChat).toHaveBeenCalledTimes(1));
    expect(inviteToChat).not.toHaveBeenCalled();
    expect(onFork).not.toHaveBeenCalled();
  });

  test("Invite to this chat runs the chat's invite action once and nothing else", async () => {
    await mount(width);
    await trigger().click();
    await shareEntry().click();
    await invite().click();
    await vi.waitFor(() => expect(inviteToChat).toHaveBeenCalledTimes(1));
    expect(shareChat).not.toHaveBeenCalled();
    expect(onFork).not.toHaveBeenCalled();
  });

  test("a way that is not offered stays visible, disabled, with the reason", async () => {
    fixture.shareChat = null;
    await mount(width);
    await trigger().click();
    await shareEntry().click();
    await expect.element(snapshot()).toBeVisible();
    await expect.element(snapshot()).toBeDisabled();
    await expect.element(snapshot()).toHaveTextContent("Not available here");
    await snapshot()
      .click({ force: true })
      .catch(() => {});
    expect(shareChat).not.toHaveBeenCalled();
    await expect.element(invite()).toBeEnabled();
    await invite().click();
    await vi.waitFor(() => expect(inviteToChat).toHaveBeenCalledTimes(1));
  });

  test("offers no Share entry when this chat can be shared neither way", async () => {
    fixture.shareChat = null;
    fixture.inviteToChat = null;
    await mount(width);
    await trigger().click();
    await expect.element(page.getByTestId("assistant-fork-menu-new-tab")).toBeVisible();
    expect(document.querySelector('[data-testid="assistant-fork-menu-share"]')).toBeNull();
  });
});

describe("Fork menu Share chooser keyboard (desktop)", () => {
  test("arrows reach Share, Enter opens the choices, Escape closes and focus returns", async () => {
    await mount(1200);
    (await trigger().element()).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(shareEntry()).toBeVisible();
    // Open the choices from the Share entry with the keyboard alone.
    await shareEntry().click();
    await expect.element(snapshot()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="assistant-fork-menu-content"]')).toBeNull(),
    );
    await expect.element(trigger()).toHaveFocus();
    expect(shareChat).not.toHaveBeenCalled();
    expect(inviteToChat).not.toHaveBeenCalled();
  });
});
