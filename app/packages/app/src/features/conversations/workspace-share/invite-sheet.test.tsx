/** @vitest-environment jsdom */
// The one Share dialog (spec rules SL-3, SL-8, SL-13 in app/docs/shared-chat.md): the Owner picks
// what people can do and how long the link lasts. The computer enforces both; this dialog only asks.
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sharedChatResources } from "@/i18n/resources/shared-chat";

const fixture = vi.hoisted(() => ({
  viewOnly: true,
  chatMode: "Always Ask" as string | null,
  shares: [] as unknown[],
  create: vi.fn(),
  revoke: vi.fn(),
  renew: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, values?: Record<string, string>) => {
      let text =
        (sharedChatResources.en as Record<string, string>)[key.replace("sharedChat.", "")] ?? key;
      for (const [name, value] of Object.entries(values ?? {}))
        text = text.replace(`{{${name}}}`, value);
      return text;
    },
  }),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
// Team access has its own tests; this dialog only links to it.
vi.mock("@/features/account-billing/organizations/share-entry", () => ({
  useTeamShare: () => null,
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => fixture.viewOnly }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ copied: vi.fn(), error: vi.fn() }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/styles/settings", () => ({ settingsStyles: { card: {} } }));
vi.mock("./styles", () => ({ sharedChatStyles: new Proxy({}, { get: () => ({}) }) }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    footer,
  }: React.PropsWithChildren<{ footer?: React.ReactNode }>) => (
    <div data-testid="sheet">
      {children}
      {footer}
    </div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    disabled,
  }: React.PropsWithChildren<{ onPress?: () => void; testID?: string; disabled?: boolean }>) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/choice-card", () => ({
  ChoiceCard: ({
    title,
    selected,
    testID,
    onPress,
  }: {
    title: string;
    selected: boolean;
    testID?: string;
    onPress: () => void;
  }) => (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-testid={testID}
      onClick={onPress}
    >
      {title}
    </button>
  ),
}));
vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: ({
    options,
    value,
    onValueChange,
  }: {
    options: { value: string; label: string; testID?: string }[];
    value: string;
    onValueChange: (value: string) => void;
  }) => (
    <div>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={option.testID}
          aria-pressed={option.value === value}
          onClick={() => onValueChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label }: { label: string }) => <span data-testid="badge">{label}</span>,
}));
vi.mock("./use-owner-shares", () => {
  // One client for every render, as the real hook gives: a new one each time restarts the dialog's
  // look at the chat and never settles.
  const client = {
    inspectWorkspaceShare: async () => ({
      code: null,
      mode: fixture.chatMode,
      reachable: { lan: false, relay: true },
    }),
    createWorkspaceShare: fixture.create,
    revokeWorkspaceShare: fixture.revoke,
    renewWorkspaceShare: fixture.renew,
  };
  const refresh = vi.fn();
  return {
    sharesChanged: vi.fn(),
    useOwnerShares: () => ({
      supported: true,
      client,
      shares: fixture.shares,
      now: 1_000,
      error: null,
      refresh,
    }),
  };
});
import { InviteSheet } from "./invite-sheet";

const HOUR = 60 * 60 * 1000;
const en = sharedChatResources.en;

beforeEach(() => {
  fixture.viewOnly = true;
  fixture.chatMode = "Always Ask";
  fixture.shares = [];
  // Creating a link makes a live share, which the list then shows, as the real computer does.
  fixture.create.mockReset().mockImplementation(async () => {
    fixture.shares = [
      {
        id: "share-new",
        agentId: "a1",
        state: "live",
        mode: "view",
        participants: [],
        expiresAt: 5_000_000,
        createdAt: 0,
        endedReason: null,
        endedAt: null,
      },
    ];
    return { invitation: "amble://shared-chat#abc" };
  });
});
afterEach(cleanup);

async function open() {
  const view = render(<InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} />);
  // The sheet asks the computer about the chat before Create can be pressed.
  await waitFor(() =>
    expect(view.getByTestId("shared-chat-create").hasAttribute("disabled")).toBe(false),
  );
  return view;
}
const press = (node: HTMLElement) => act(async () => void fireEvent.click(node));
/** The access row folds the two levels away, as the chevron in the Share popover does. */
const openLevels = (view: ReturnType<typeof render>) =>
  press(view.getByTestId("shared-chat-access-row"));
const openTerms = (view: ReturnType<typeof render>) =>
  press(view.getByTestId("shared-chat-terms-toggle"));

it("starts on View only for one week, with the view-only terms", async () => {
  const view = await open();
  expect(view.getByTestId("shared-chat-level").textContent).toBe(en.modeTagView);
  await openLevels(view);
  expect(view.getByTestId("shared-chat-mode-view").getAttribute("aria-checked")).toBe("true");
  expect(view.getByTestId("shared-chat-duration-week").getAttribute("aria-pressed")).toBe("true");
  await openTerms(view);
  expect(view.getByTestId("shared-chat-term-seesHistory")).toBeTruthy();
  expect(view.queryByTestId("shared-chat-term-canRunCommands")).toBeNull();
  expect(view.queryByTestId("shared-chat-term-onlyYouApprove")).toBeNull();
  expect(view.getByTestId("shared-chat-term-cannotDo").textContent).toContain(en.cannotDo);
});

it("asks the computer for a view-only link lasting a week", async () => {
  const view = await open();
  await press(view.getByTestId("shared-chat-create"));
  expect(fixture.create).toHaveBeenCalledExactlyOnceWith("a1", true, {
    mode: "view",
    durationMs: 7 * 24 * HOUR,
  });
  await waitFor(() =>
    expect(view.getByTestId("shared-chat-invitation").textContent).toContain("amble://"),
  );
});

it("lists the command warning and the approval rule when Can send messages is chosen", async () => {
  const view = await open();
  await openLevels(view);
  await press(view.getByTestId("shared-chat-mode-send"));
  await openTerms(view);
  expect(view.getByTestId("shared-chat-mode-send").getAttribute("aria-checked")).toBe("true");
  expect(view.getByTestId("shared-chat-term-seesHistory").textContent).toContain("secrets");
  expect(view.getByTestId("shared-chat-term-canRunCommands")).toBeTruthy();
  expect(view.getByTestId("shared-chat-term-onlyYouApprove")).toBeTruthy();
  await press(view.getByTestId("shared-chat-create"));
  expect(fixture.create).toHaveBeenCalledWith(
    "a1",
    true,
    expect.objectContaining({ mode: "send" }),
  );
});

it.each([
  ["hour", HOUR],
  ["day", 24 * HOUR],
  ["week", 7 * 24 * HOUR],
])("asks for a link lasting one %s", async (choice, ms) => {
  const view = await open();
  await press(view.getByTestId(`shared-chat-duration-${choice}`));
  await press(view.getByTestId("shared-chat-create"));
  expect(fixture.create).toHaveBeenCalledWith(
    "a1",
    true,
    expect.objectContaining({ durationMs: ms }),
  );
});

it("shows the no-approval badge only for a link that can send in a mode that does not ask", async () => {
  fixture.chatMode = "Bypass Permissions";
  const view = await open();
  expect(view.queryByTestId("badge")).toBeNull();
  await openLevels(view);
  await press(view.getByTestId("shared-chat-mode-send"));
  expect(view.getByTestId("badge").textContent).toContain("Bypass Permissions");
  await press(view.getByTestId("shared-chat-mode-view"));
  expect(view.queryByTestId("badge")).toBeNull();
});

it("shows no badge for a chat that asks before acting", async () => {
  const view = await open();
  await openLevels(view);
  await press(view.getByTestId("shared-chat-mode-send"));
  expect(view.queryByTestId("badge")).toBeNull();
});

it("offers only Can send messages on a computer that cannot enforce view only, and never asks for view", async () => {
  fixture.viewOnly = false;
  const view = await open();
  expect(view.getByTestId("shared-chat-level").textContent).toBe(en.modeTagSend);
  await openLevels(view);
  expect(view.queryByTestId("shared-chat-mode-view")).toBeNull();
  expect(view.getByTestId("shared-chat-mode-send").getAttribute("aria-checked")).toBe("true");
  expect(view.getByTestId("shared-chat-view-only-unsupported")).toBeTruthy();
  await press(view.getByTestId("shared-chat-create"));
  expect(fixture.create).toHaveBeenCalledWith(
    "a1",
    true,
    expect.objectContaining({ mode: "send" }),
  );
});

it("keeps the terms folded away until asked for", async () => {
  const view = await open();
  expect(view.queryByTestId("shared-chat-terms")).toBeNull();
  await openTerms(view);
  expect(view.getByTestId("shared-chat-terms")).toBeTruthy();
  await openTerms(view);
  expect(view.queryByTestId("shared-chat-terms")).toBeNull();
});

it("replaces the choices with the link, who is here, Renew and Stop once a link is live", async () => {
  fixture.shares = [
    {
      id: "share-1",
      agentId: "a1",
      state: "live",
      mode: "view",
      participants: ["Ada"],
      expiresAt: 5_000_000,
      createdAt: 0,
      endedReason: null,
      endedAt: null,
    },
  ];
  const view = render(<InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} />);
  expect(view.queryByTestId("shared-chat-mode-view")).toBeNull();
  expect(view.queryByTestId("shared-chat-create")).toBeNull();
  expect(view.getByTestId("shared-chat-owner").textContent).toContain(en.owner);
  expect(view.getByTestId("shared-chat-guest").textContent).toContain("Ada");
  expect(view.getByTestId("shared-chat-guest").textContent).toContain(en.modeTagView);
  expect(view.getByTestId("shared-chat-renew")).toBeTruthy();
  await press(view.getByTestId("shared-chat-stop"));
  expect(fixture.revoke).toHaveBeenCalledWith("share-1");
});

it("lists the owner first and says when nobody has joined", async () => {
  fixture.shares = [
    {
      id: "share-2",
      agentId: "a1",
      state: "live",
      mode: "send",
      participants: [],
      expiresAt: 5_000_000,
      createdAt: 0,
      endedReason: null,
      endedAt: null,
    },
  ];
  const view = render(
    <InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} hostName="Studio" />,
  );
  expect(view.getByTestId("shared-chat-owner").textContent).toContain("Studio");
  expect(view.getByTestId("shared-chat-owner").textContent).toContain(en.youSuffix);
  expect(view.getByTestId("shared-chat-level").textContent).toBe(en.modeTagSend);
  expect(view.queryByTestId("shared-chat-guest")).toBeNull();
  expect(view.getByTestId("shared-chat-nobody")).toBeTruthy();
  // The link was shown once, when it was made; with it gone, Copy link waits for a new share.
  expect(view.getByTestId("shared-chat-link-once")).toBeTruthy();
  expect(view.getByTestId("shared-chat-copy").hasAttribute("disabled")).toBe(true);
});

it("offers Apps and exports only where the workspace has something to share, and Chats shared with you always", async () => {
  const onOpenContent = vi.fn();
  const without = render(<InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} />);
  expect(without.queryByTestId("shared-chat-open-content")).toBeNull();
  expect(without.getByTestId("shared-chat-open-joined")).toBeTruthy();
  without.unmount();
  const view = render(
    <InviteSheet serverId="s1" agentId="a1" onClose={vi.fn()} onOpenContent={onOpenContent} />,
  );
  await press(view.getByTestId("shared-chat-open-content"));
  expect(onOpenContent).toHaveBeenCalledOnce();
});
