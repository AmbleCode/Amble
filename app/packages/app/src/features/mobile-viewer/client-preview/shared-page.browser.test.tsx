import React, { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createRegistriesRoot } from "@/core-actions/testing";
import { sharedInventoryEnglish } from "@/i18n/resources/shared-inventory";
import { sharedChatResources } from "@/i18n/resources/shared-chat";
import { AppLibrary } from "./app-library";
import { SharedInventory, type SharedInventoryProps } from "./shared-inventory";
import { SharedOutgoing } from "./shared-outgoing";

const ports = vi.hoisted(() => ({
  listChats: vi.fn(),
  leave: vi.fn(),
  openChat: vi.fn(),
  takeLink: vi.fn(),
  join: vi.fn(),
  joined: null as null | ((chat: unknown) => void),
  open: vi.fn(),
  push: vi.fn(),
  confirm: vi.fn(),
  listWorkspaceShares: vi.fn(),
  getPreviewAccessState: vi.fn(),
  getPreviewSharedContent: vi.fn(),
  revokeWorkspaceShare: vi.fn(),
  revokePreviewAccess: vi.fn(),
  owner: true,
  connected: true,
}));
vi.mock("expo-router", async () => ({
  useRouter: () => ({ push: ports.push }),
  useFocusEffect: (await import("react")).useEffect,
}));
vi.mock("./platform", () => ({ getClientPreviewBridge: () => undefined }));
vi.mock("./shared-app-about-sheet", () => ({ SharedAppAboutSheet: () => null }));
vi.mock("./shared-app-tile", () => ({ SharedAppTile: () => null }));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => [],
    getSnapshot: () => null,
    subscribe: () => () => undefined,
  }),
  useHosts: () => [{ serverId: "studio", label: "Studio PC" }],
  useHostRuntimeClient: () => ports,
  useHostRuntimeIsConnected: () => ports.connected,
  useHostRuntimeConnectionStatus: () => (ports.connected ? "online" : "offline"),
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeStore: () => ({
    getHosts: () => [],
    getSnapshot: () => null,
    subscribe: () => () => undefined,
  }),
  useHostRegistryLoaded: () => true,
  useHostRegistryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeHelloRejection: () => null,
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
  useHostsOnFirstConnection: () => new Set(),
  getHostRuntimeConnectionStatusSince: () => null,
  isHostRuntimeConnected: () => ports.connected,
  isHostRuntimeDirectoryLoading: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
}));
vi.mock("@/runtime/host-features", async (original) => ({
  ...(await original<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
}));
vi.mock("@/hooks/use-is-local-daemon", async (original) => ({
  ...(await original<typeof import("@/hooks/use-is-local-daemon")>()),
  useLocalDaemonServerId: () => null,
  useIsLocalDaemon: () => false,
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/stores/session-store")>();
  return {
    ...original,
    useSessionStore: Object.assign(
      (select: (state: unknown) => unknown) =>
        select({
          ...original.useSessionStore.getState(),
          sessions: {
            studio: {
              client: ports,
              serverInfo: {
                permissions: ports.owner ? ["daemon.manage", "access.manage"] : ["app.share"],
                features: {
                  workspaceShare: true,
                  previewAccessManagement: true,
                  sharedContent: true,
                },
              },
            },
          },
        }),
      original.useSessionStore,
    ),
  };
});
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: ports.confirm }));
vi.mock("@/features/conversations/workspace-share/guest-ports", () => ({
  savedChats: { list: ports.listChats },
  liveChats: { leave: ports.leave },
}));
vi.mock("@/features/conversations/workspace-share/intake", () => ({
  takePendingLink: ports.takeLink,
  useOpenJoinedChat: () => ports.openChat,
  useSharedChatIntake: () => () => false,
}));
vi.mock("@/features/conversations/workspace-share/join-modal", () => ({
  JoinSharedChatModal: ({
    visible,
    initialLink,
    onJoined,
  }: {
    visible: boolean;
    initialLink: string;
    onJoined(chat: unknown): void;
  }) => {
    ports.joined = onJoined;
    return visible ? (
      <div data-testid="join-modal">{initialLink || "Join a shared chat"}</div>
    ) : null;
  },
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<typeof import("react-i18next")>()),
  useTranslation: () => ({
    i18n: { language: "en" },
    t: (key: string, params: Record<string, string> = {}) => {
      const resources = {
        sharedChat: sharedChatResources.en,
        sharedInventory: sharedInventoryEnglish,
      };
      let value: unknown = resources;
      for (const part of key.split("."))
        value = (value as Record<string, unknown> | undefined)?.[part];
      return (typeof value === "string" ? value : (params.defaultValue ?? key)).replace(
        /{{(\w+)}}/g,
        (_, name: string) => params[name] ?? "",
      );
    },
  }),
}));

const now = Date.now();
const chat = {
  shareId: "saved",
  title: "Launch review",
  workspaceLabel: "Storefront",
  computerName: "Alex’s Mac",
  expiresAt: now + 86_400_000,
};
const ownerChat = {
  id: "live",
  agentId: "agent",
  workspaceId: "project",
  title: "Release checklist",
  state: "live",
  mode: "view",
  createdAt: now,
  expiresAt: now + 86_400_000,
};
const grant = (name: string, label: string) => ({
  id: name,
  workspaceId: "project",
  scriptName: name,
  label,
  pairedAt: now,
});
const preview = {
  workspaceId: "project",
  scriptName: "web",
  title: "Storefront preview",
  available: true,
};
const video = {
  workspaceId: "project",
  scriptName: "export",
  title: "Checkout walkthrough",
  kind: "video",
};
let root: Root;
let node: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  ports.owner = true;
  ports.connected = true;
  ports.takeLink.mockReset().mockReturnValue(null);
  ports.listChats.mockReset().mockResolvedValue([chat]);
  ports.listWorkspaceShares.mockReset().mockResolvedValue([ownerChat]);
  ports.getPreviewAccessState.mockReset().mockResolvedValue({
    targets: [preview],
    nativeTargets: [],
    devices: [grant("web", "Lee’s iPad"), grant("export", "Maya’s phone")],
  });
  ports.getPreviewSharedContent.mockReset().mockResolvedValue([video]);
  ports.revokeWorkspaceShare.mockReset().mockResolvedValue(undefined);
  ports.revokePreviewAccess.mockReset().mockResolvedValue(undefined);
  ports.leave.mockReset().mockResolvedValue(undefined);
  ports.confirm.mockReset().mockResolvedValue(false);
  ports.openChat.mockClear();
  ports.open.mockClear();
  ports.join.mockClear();
  node = document.createElement("div");
  document.body.append(node);
  root = createRegistriesRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});

function renderReceived(props: SharedInventoryProps) {
  return <SharedInventory {...props} />;
}
async function mount(width = 834, { empty = false, loading = false } = {}) {
  const height = width < 600 ? 1080 : 980;
  await page.viewport(width, height);
  Object.assign(node.style, {
    width: `${width}px`,
    minHeight: `${height}px`,
    boxSizing: "border-box",
    padding: "16px",
    background: "#fafafa",
  });
  await act(async () =>
    root.render(
      <AppLibrary
        connections={
          empty
            ? []
            : [
                { connectionId: "received", label: "Inventory dashboard", appOnly: true },
                {
                  connectionId: "blocked",
                  label: "Blocked dashboard",
                  appOnly: true,
                  blocked: true,
                },
              ]
        }
        connectionsLoading={loading}
        busy={false}
        error={null}
        onOpen={ports.open}
        onRefresh={() => undefined}
        onBackToProjects={() => undefined}
        onManage={ports.join}
        shared={{ title: "Shared", renderReceived, outgoing: <SharedOutgoing /> }}
      />,
    ),
  );
}

const shots = import.meta.env.VITE_SHARED_PAGE_SHOTS as string | undefined;
async function screenshot(name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

it.each([390, 834, 1440])("renders the mixed inventory at %ipx", async (width) => {
  await mount(width);
  await expect.element(page.getByText("Launch review")).toBeVisible();
  await expect.element(page.getByText("Inventory dashboard")).toBeVisible();
  await expect.element(page.getByText("Checkout walkthrough")).toBeVisible();
  await expect.element(page.getByText(/Preview · Lee’s iPad/)).toBeVisible();
  expect(node.scrollWidth).toBeLessThanOrEqual(width);
  await screenshot(`mixed-${width}`);
});

it("shows loading, the two invitation actions, and a true empty state", async () => {
  ports.listChats.mockReturnValueOnce(new Promise(() => undefined));
  await mount(390, { empty: true, loading: true });
  await expect.element(page.getByText(sharedInventoryEnglish.loading)).toBeVisible();
  expect(page.getByText(sharedInventoryEnglish.empty).query()).toBeNull();
  await screenshot("loading-390");
});

it("shows one empty state and opens both existing intake flows", async () => {
  ports.listChats.mockResolvedValue([]);
  ports.listWorkspaceShares.mockResolvedValue([]);
  ports.getPreviewAccessState.mockResolvedValue({ targets: [], devices: [] });
  await mount(834, { empty: true });
  await expect.element(page.getByText(sharedInventoryEnglish.empty)).toBeVisible();
  await screenshot("empty-834");
  await page.getByTestId("app-library-add-invitation").click();
  expect(ports.join).toHaveBeenCalledOnce();
  await page.getByTestId("shared-chats-join").click();
  await expect.element(page.getByTestId("join-modal")).toBeVisible();
  ports.listChats.mockResolvedValue([chat]);
  await act(async () => ports.joined?.(chat));
  expect(ports.openChat).toHaveBeenCalledExactlyOnceWith(chat);
});

it("preserves other rows on a partial read failure and retries the affected data", async () => {
  ports.listChats.mockRejectedValueOnce(new Error("locked")).mockResolvedValue([chat]);
  ports.getPreviewSharedContent.mockRejectedValueOnce(new Error("unavailable"));
  await mount();
  await expect.element(page.getByText(sharedChatResources.en.loadError)).toBeVisible();
  await expect.element(page.getByText(sharedInventoryEnglish.outgoingError)).toBeVisible();
  await expect.element(page.getByText("Inventory dashboard")).toBeVisible();
  await screenshot("partial-error-834");
  await page.getByTestId("shared-chats-retry").click();
  await expect.element(page.getByText("Launch review")).toBeVisible();
});

it("opens received items, omits Open for a blocked sender and honors a pasted chat link", async () => {
  ports.takeLink.mockReturnValue("amble://shared-chat#fixture");
  await mount();
  await expect
    .element(page.getByTestId("join-modal"))
    .toHaveTextContent("amble://shared-chat#fixture");
  await page.getByRole("button", { name: "Open Inventory dashboard" }).click();
  expect(ports.open).toHaveBeenCalledExactlyOnceWith("received");
  await page.getByRole("button", { name: "Open Launch review" }).click();
  expect(ports.openChat).toHaveBeenCalledExactlyOnceWith(chat);
  expect(page.getByRole("button", { name: "Open Blocked dashboard" }).query()).toBeNull();
});

it("labels an expired or ended saved chat rather than treating it as live", async () => {
  ports.listChats.mockResolvedValue([
    { ...chat, expiresAt: now - 1 },
    { ...chat, shareId: "ended", title: "Earlier review", ended: "ended" },
  ]);
  await mount();
  await expect
    .element(page.getByText(new RegExp(sharedChatResources.en.expiredTitle)))
    .toBeVisible();
  await expect.element(page.getByText(new RegExp(sharedChatResources.en.endedTitle))).toBeVisible();
});

it("removes a received chat only from this device", async () => {
  ports.listChats.mockResolvedValueOnce([chat]).mockResolvedValue([]);
  await mount();
  await page.getByRole("button", { name: "Actions for Launch review" }).click();
  await page.getByTestId("saved-shared-chat-remove-saved").click();
  await expect.element(page.getByText("Launch review")).not.toBeInTheDocument();
  expect(ports.leave).toHaveBeenCalledExactlyOnceWith("saved");
  expect(ports.revokeWorkspaceShare).not.toHaveBeenCalled();
});

it("stops only the confirmed grant on its owning computer", async () => {
  await mount();
  await page.getByRole("button", { name: "Actions for Checkout walkthrough" }).click();
  await page.getByText(sharedInventoryEnglish.stop, { exact: true }).click();
  expect(ports.revokePreviewAccess).not.toHaveBeenCalled();
  ports.confirm.mockResolvedValue(true);
  await page.getByRole("button", { name: "Actions for Checkout walkthrough" }).click();
  await page.getByText(sharedInventoryEnglish.stop, { exact: true }).click();
  await expect.element(page.getByText("Checkout walkthrough")).not.toBeInTheDocument();
  expect(ports.revokePreviewAccess).toHaveBeenCalledExactlyOnceWith({ deviceId: "export" });
  expect(ports.revokeWorkspaceShare).not.toHaveBeenCalled();
});

it("does not request owner lists for an app-share-only connection", async () => {
  ports.owner = false;
  await mount();
  await expect.element(page.getByText("Launch review")).toBeVisible();
  expect(ports.listWorkspaceShares).not.toHaveBeenCalled();
  expect(ports.getPreviewAccessState).not.toHaveBeenCalled();
});
