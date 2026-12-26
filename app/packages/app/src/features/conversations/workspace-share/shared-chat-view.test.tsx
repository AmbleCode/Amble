/** @vitest-environment jsdom */
// A joined shared chat on the guest's screen (spec rules SL-1, SL-3, SL-13 in
// app/docs/shared-chat.md): view-only reads like a read-only subagent chat, while a link that can
// send gets the standard composer with no model or permission controls.
import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import type { GuestChatState } from "./guest-controller";

const fixture = vi.hoisted(() => ({
  draft: "",
  sent: [] as string[],
  send: vi.fn<(shareId: string, text: string) => Promise<boolean>>(),
  rename: vi.fn(),
  leave: vi.fn(),
}));
fixture.send.mockImplementation(async (_shareId: string, text: string) => {
  fixture.sent.push(text);
  return true;
});

const en = sharedChatResources.en;
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, values?: Record<string, string>) => {
      let text =
        (sharedChatResources.en as Record<string, string>)[key.replace("sharedChat.", "")] ?? key;
      for (const [name, value] of Object.entries(values ?? {})) {
        text = text.replace(`{{${name}}}`, value);
      }
      return text;
    },
  }),
}));
vi.mock("react-native-reanimated", async () => {
  const React = await import("react");
  return {
    default: {
      View: ({ children }: { children?: React.ReactNode }) =>
        React.createElement("div", null, children),
    },
  };
});
vi.mock("@/chat-rail", () => ({ CHAT_COLUMN_RAIL_DATASET: {} }));
vi.mock("@/constants/layout", () => ({
  FOOTER_HEIGHT: 75,
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/keyboard/shift", () => ({
  useKeyboardShiftStyle: () => ({ style: {} }),
}));
vi.mock("@/components/headers/compact-header", () => ({
  CompactHeader: () => <header data-testid="compact-header" />,
}));
vi.mock("@/components/headers/screen-header", () => ({
  ScreenHeader: ({ left, right }: { left?: React.ReactNode; right?: React.ReactNode }) => (
    <header>
      {left}
      {right}
    </header>
  ),
}));
vi.mock("@/components/headers/screen-title", () => ({
  ScreenTitle: ({ children }: { children?: React.ReactNode }) => <h1>{children}</h1>,
}));
vi.mock("@/components/headers/sidebar-menu-toggle", () => ({
  SidebarMenuToggle: () => <button type="button" aria-label="Menu" />,
}));
vi.mock("@/components/message", () => ({
  MessageOuterSpacingProvider: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/status-icon", () => ({
  StatusIcon: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/tool-call-sheet", () => ({
  ToolCallSheetProvider: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    disabled,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/control-geometry", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/control-geometry")>()),
  TOOLBAR_CONTROL_HEIGHT: 28,
  TOOLBAR_DISC_SIZE: 28,
}));
vi.mock("@/components/ui/press-highlight", () => ({
  PressHighlight: ({
    children,
    onPress,
    accessibilityLabel,
    disabled,
    testID,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      disabled={disabled}
      data-testid={testID}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", async () => {
  const React = await import("react");
  const EditingTextInput = React.forwardRef<
    { reset(): void },
    {
      initialValue?: string;
      onChangeText?: (text: string) => void;
      accessibilityLabel?: string;
      placeholder?: string;
      testID?: string;
    }
  >(function EditingTextInput(
    { initialValue, onChangeText, accessibilityLabel, placeholder, testID },
    ref,
  ) {
    React.useImperativeHandle(ref, () => ({ reset: () => undefined }));
    return (
      <textarea
        data-testid={testID}
        aria-label={accessibilityLabel}
        placeholder={placeholder}
        defaultValue={initialValue}
        onChange={(event) => onChangeText?.(event.target.value)}
      />
    );
  });
  return { EditingTextInput };
});
vi.mock("@/composer/input/toolbar-rails", () => ({
  COMPOSER_CORNER_RADIUS: 16,
  COMPOSER_PADDING_BOTTOM: 12,
  COMPOSER_PADDING_HORIZONTAL: 16,
  COMPOSER_PADDING_TOP: 16,
}));
vi.mock("@/components/user-message/expansion-context", async () => {
  const React = await import("react");
  return {
    UserMessageExpansionContext: React.createContext({}),
    useAgentUserMessageExpansion: () => ({}),
  };
});
vi.mock("@/tool-calls/expansion-context", async () => {
  const React = await import("react");
  return {
    ToolCallExpansionContext: React.createContext({}),
    useAgentToolCallExpansion: () => ({}),
  };
});
vi.mock("./guest-ports", () => ({
  liveChats: {
    draft: () => fixture.draft,
    setDraft: (_shareId: string, text: string) => {
      fixture.draft = text;
    },
    send: fixture.send,
    rename: fixture.rename,
    leave: fixture.leave,
  },
}));
vi.mock("./guest-items", () => ({
  GuestRow: ({ item }: { item: { type: string; text?: string } }) => (
    <div data-testid={`guest-row-${item.type}`}>{item.text ?? item.type}</div>
  ),
}));

function state(overrides: Partial<GuestChatState> = {}): GuestChatState {
  return {
    phase: "ready",
    status: "idle",
    expiresAt: Date.now() + 3_600_000,
    title: "Login fix",
    workspaceLabel: "My app",
    computerName: "Studio Mac",
    items: [{ type: "assistant_message", text: "Hello" }],
    people: ["Ada"],
    name: "Ada",
    problem: null,
    sending: false,
    viewOnly: true,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  fixture.draft = "";
  fixture.sent = [];
  fixture.send.mockClear();
});

it("view-only reads as a source callout with the computer name and no composer", async () => {
  const { SharedChatView } = await import("./shared-chat-view");
  const view = render(<SharedChatView shareId="share" state={state()} />);
  const callout = view.getByTestId("shared-chat-view-only");
  expect(callout.textContent).toContain("from Owner (Studio Mac)");
  expect(callout.textContent).toContain(en.viewOnlyNotice);
  expect(view.queryByTestId("shared-chat-message-input")).toBeNull();
  expect(view.queryByTestId("shared-chat-send")).toBeNull();
  expect(view.container.querySelector('[aria-label*="model" i]')).toBeNull();
  expect(view.container.querySelector('[aria-label*="mode" i]')).toBeNull();
});

it("omits the parentheses when an older computer sends no name", async () => {
  const { SharedChatView } = await import("./shared-chat-view");
  const view = render(<SharedChatView shareId="share" state={state({ computerName: null })} />);
  expect(view.getByTestId("shared-chat-source").textContent).toBe("from Owner");
});

it("a link that can send uses the composer with message text and send only", async () => {
  const { SharedChatView } = await import("./shared-chat-view");
  const view = render(<SharedChatView shareId="share" state={state({ viewOnly: false })} />);
  expect(view.queryByTestId("shared-chat-view-only")).toBeNull();
  const input = view.getByTestId("shared-chat-message-input");
  expect(input).toBeTruthy();
  expect(view.getByTestId("shared-chat-send")).toBeTruthy();
  expect(view.container.querySelector('[aria-label*="model" i]')).toBeNull();
  expect(view.container.querySelector('[aria-label*="mode" i]')).toBeNull();

  fireEvent.change(input, { target: { value: "Hello there" } });
  fireEvent.click(view.getByTestId("shared-chat-send"));
  await waitFor(() => expect(fixture.sent).toEqual(["Hello there"]));
});
