import React, { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import {
  collectAllTabs,
  findPaneById,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import { resolveNotificationTarget } from "@/utils/notification-routing";
import { bindNativeNotificationResponses, type NativeNotificationResponse } from "./index";

vi.mock("expo-router", () => ({
  router: {},
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useRouter: () => ({}),
  useSegments: () => [],
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

interface Response extends NativeNotificationResponse {
  notification: NativeNotificationResponse["notification"] & {
    request: { identifier: string; content: { data: Record<string, unknown> } };
  };
}
const notification = (agentId: string, date: number): Response => ({
  notification: {
    date,
    request: {
      identifier: "native-notice",
      content: { data: { serverId: "phone-host", workspaceId: "workspace", agentId } },
    },
  },
  actionIdentifier: "default",
});
let cached: Response | null;
let receive: ((response: Response) => void) | null;
let root: Root;
let container: HTMLDivElement;
const workspaceKey = "phone-host:workspace";
const handle = vi.fn((response: Response) => {
  const target = resolveNotificationTarget(response.notification.request.content.data);
  if (target.serverId && target.workspaceId && target.agentId)
    useWorkspaceLayoutStore.getState().openTab({
      workspaceKey: `${target.serverId}:${target.workspaceId}`,
      target: { kind: "agent", agentId: target.agentId },
      intent: "reveal",
      pin: true,
    });
});

function NotificationOwner() {
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[workspaceKey]);
  useEffect(
    () =>
      bindNativeNotificationResponses({
        subscribe: (callback: (response: Response) => void) => {
          receive = callback;
          return {
            remove() {
              receive = null;
            },
          };
        },
        readInitial: async () => cached,
        peekLast: () => cached,
        clearLast: () => {
          cached = null;
        },
        handle,
        onError: vi.fn(),
      }),
    [],
  );
  return <output>{layout && findPaneById(layout.root, layout.focusedPaneId)?.focusedTabId}</output>;
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  cached = null;
  receive = null;
  handle.mockClear();
  const store = useWorkspaceLayoutStore.getState();
  store.purgeWorkspace(workspaceKey);
  store.openTab({ workspaceKey, target: { kind: "agent", agentId: "first" }, intent: "reveal" });
  store.openTab({ workspaceKey, target: { kind: "agent", agentId: "chosen" }, intent: "reveal" });
  const draft = store.openTab({
    workspaceKey,
    target: { kind: "draft", draftId: "keep-input" },
    intent: "new",
  });
  store.setTabState(workspaceKey, draft!, { text: "Preserve my draft" });
  store.focusTab(workspaceKey, "agent_chosen");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

test("a consumed native tap cannot replace the later chat selection when the router remounts", async () => {
  await act(async () => root.render(<NotificationOwner key="first-mount" />));
  const tap = notification("first", 1);
  await act(async () => {
    cached = tap;
    receive!(tap);
  });
  expect(container.textContent).toBe("agent_first");
  await act(async () => useWorkspaceLayoutStore.getState().focusTab(workspaceKey, "agent_chosen"));
  await act(async () => root.render(<NotificationOwner key="reopened" />));
  expect(container.textContent).toBe("agent_chosen");
  expect(handle).toHaveBeenCalledOnce();
  const tabs = collectAllTabs(
    useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root,
  );
  expect(tabs.find((tab) => tab.target.kind === "draft")?.state).toEqual({
    text: "Preserve my draft",
  });
});

test("a fresh native launch tap still opens the exact chat once", async () => {
  cached = notification("first", 1);
  await act(async () => root.render(<NotificationOwner />));
  expect(container.textContent).toBe("agent_first");
  expect(cached).toBeNull();
  expect(handle).toHaveBeenCalledOnce();
});

test("a plain phone router restart leaves the selected chat alone", async () => {
  await act(async () => root.render(<NotificationOwner key="first-mount" />));
  await act(async () => root.render(<NotificationOwner key="reopened" />));
  expect(container.textContent).toBe("agent_chosen");
  expect(handle).not.toHaveBeenCalled();
});

test("a later native notification with the same identifier is still actionable", async () => {
  await act(async () => root.render(<NotificationOwner />));
  await act(async () => {
    const tap = notification("first", 1);
    cached = tap;
    receive!(tap);
  });
  await act(async () => {
    const tap = notification("chosen", 2);
    cached = tap;
    receive!(tap);
  });
  expect(container.textContent).toBe("agent_chosen");
  expect(handle).toHaveBeenCalledTimes(2);
});
