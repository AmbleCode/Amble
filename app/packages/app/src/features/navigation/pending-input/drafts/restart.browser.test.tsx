import { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { within } from "@testing-library/dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { page, userEvent } from "vitest/browser";
import { afterEach, expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { PendingPermission } from "@/types/shared";
import type { Theme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { AssistantFileLinkResolverProvider } from "@/assistant-file-links";
import { useSessionStore } from "@/stores/session-store";
import { PermissionRequestCard } from "../permission-card";
import { PendingInputDraftLifetime } from "../lifetime";
import { getPendingInputModel, retirePendingInputModels } from "../model";
import { PENDING_DRAFT_KEY } from "./persistence";

const fixture = vi.hoisted(() => ({
  dark: true,
  scale: 1,
  current: true,
  account: "account-a",
  listeners: new Set<() => void>(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => localStorage.getItem(key),
    setItem: async (key: string, value: string) => {
      localStorage.setItem(key, value);
    },
    removeItem: async (key: string) => {
      localStorage.removeItem(key);
    },
  },
}));
vi.mock("@/features/account-billing/account/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/account-billing/account/session")>()),
  getAccountBridge: () => ({
    request: async () => ({ phase: "connected", userId: fixture.account }),
  }),
  subscribeAccountSession: () => () => {},
}));
vi.mock("@/utils/app-visibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/app-visibility")>()),
  getIsAppActivelyVisible: () => true,
}));
vi.mock("@/runtime/host-runtime", async () => {
  const { useSessionStore: sessions } = await import("@/stores/session-store");
  const host = {
    serverId: "phone-restart",
    createdAt: 1,
    connections: [{ type: "relay", daemonPublicKeyB64: "fixture-host-key" }],
  };
  const runtime = {
    getHosts: () => [host],
    isHostRegistryLoaded: () => true,
    getSnapshot: () => ({
      client: sessions.getState().sessions[host.serverId]?.client,
      clientGeneration: 1,
      connectionEpoch: 1,
      connectionStatus: "online",
    }),
    hasCurrentAgentSnapshot: () => fixture.current,
    subscribe: (_server: string, listener: () => void) => {
      fixture.listeners.add(listener);
      return () => {
        fixture.listeners.delete(listener);
      };
    },
    subscribeHostList: () => () => {},
  };
  return {
    ...(await import("../../../../../test-stubs/host-runtime")),
    getHostRuntimeStore: () => runtime,
    useHosts: () => [],
    useHostRuntimeClient: () => runtime.getSnapshot().client,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeSnapshot: () => null,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = (): Theme => {
    const palette = fixture.dark ? darkTheme : lightTheme;
    return {
      ...palette,
      fontSize: Object.fromEntries(
        Object.entries(palette.fontSize).map(([name, size]) => [name, size * fixture.scale]),
      ) as Theme["fontSize"],
    };
  };
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark" },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(theme()) : styles)[key],
          },
        ),
    },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme()) });
      },
  };
});

const serverId = "phone-restart";
const prompt =
  "Which implementation should continue after reviewing the original worker's unfinished changes?";
const permission: PendingPermission = {
  key: "agent:question",
  agentId: "agent",
  request: {
    id: "question",
    provider: "claude",
    kind: "question",
    name: "AskUserQuestion",
    input: {
      questions: [
        {
          header: "Approach",
          question: prompt,
          options: [
            {
              label: "Keep the existing workflow",
              description: "Preserve provider choices and all required decisions.",
            },
            { label: "Review another approach" },
          ],
          multiSelect: true,
          allowOther: true,
        },
      ],
    },
  },
};
let root: Root | null = null;
let container: HTMLDivElement | null = null;
let query: QueryClient | null = null;

function connectedClient(send: DaemonClient["respondToPermissionAndWait"]): DaemonClient {
  return {
    isConnected: true,
    getLastServerInfoMessage: () => ({ serverId }),
    respondToPermissionAndWait: send,
  } as unknown as DaemonClient;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  query?.clear();
  query = null;
  retirePendingInputModels(serverId);
  useSessionStore.getState().clearSession(serverId);
  localStorage.removeItem(PENDING_DRAFT_KEY);
  expect(fixture.listeners.size).toBe(0);
});

test.each([
  { width: 320, height: 844, dark: true, scale: 1 },
  { width: 390, height: 844, dark: false, scale: 1 },
  { width: 1200, height: 900, dark: true, scale: 1 },
  { width: 320, height: 420, dark: false, scale: 1.35 },
])(
  "real inline recovery and explicit response at $width × $height, font $scale",
  async ({ width, height, dark, scale }) => {
    await page.viewport(width, height);
    await i18n.changeLanguage("en");
    Object.assign(fixture, { dark, scale, current: true, account: "account-a" });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    document.body.style.margin = "16px";
    document.body.style.background = dark ? "#18181b" : "#fff";
    localStorage.removeItem(PENDING_DRAFT_KEY);
    const send = vi.fn<DaemonClient["respondToPermissionAndWait"]>(
      async (agentId, requestId, resolution) => ({ agentId, requestId, resolution }),
    );
    const client = connectedClient(send);
    const store = useSessionStore.getState();
    store.initializeSession(serverId, client, 1);
    store.setHasHydratedAgents(serverId, true);
    store.updateSessionServerInfo(serverId, { serverId, hostname: null, version: null });
    store.setPendingPermissions(serverId, new Map([[permission.key, permission]]));
    container = document.createElement("div");
    container.style.maxWidth = "880px";
    document.body.appendChild(container);
    query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const mount = () => {
      root = createRoot(container!);
      act(() =>
        root!.render(
          <QueryClientProvider client={query!}>
            <AssistantFileLinkResolverProvider serverId={serverId} workspaceRoot="C:/Projects/Demo">
              <PendingInputDraftLifetime serverId={serverId} client={client} />
              <PermissionRequestCard serverId={serverId} permission={permission} client={client} />
            </AssistantFileLinkResolverProvider>
          </QueryClientProvider>,
        ),
      );
    };
    mount();
    let view = within(container);
    let input = view.getByRole<HTMLInputElement>("textbox", { name: prompt });
    await userEvent.type(input, "My unsent phone answer");
    await userEvent.click(view.getByRole("checkbox", { name: /Keep the existing workflow/ }));
    await expect
      .poll(() => getPendingInputModel(serverId, permission).getState().persistence)
      .toBe("saved");
    act(() => root!.unmount());
    retirePendingInputModels(serverId);
    mount();
    view = within(container);
    input = view.getByRole<HTMLInputElement>("textbox", { name: prompt });
    await expect.poll(() => input.value).toBe("My unsent phone answer");
    expect(
      view
        .getByRole("checkbox", { name: /Keep the existing workflow/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    await userEvent.click(input);
    act(() => {
      input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        input,
        "My unsent phone answer 日本語",
      );
      input.dispatchEvent(
        new InputEvent("input", { bubbles: true, data: "日本語", isComposing: true }),
      );
      input.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "日本語" }),
      );
    });
    expect(getPendingInputModel(serverId, permission).getState().otherTexts[0]).toBe(
      "My unsent phone answer 日本語",
    );
    expect(document.activeElement).toBe(input);
    const submit = view.getByRole("button", { name: "Submit" });
    fixture.current = false;
    await act(async () => submit.click());
    expect(send).not.toHaveBeenCalled();
    act(() => {
      for (const listener of fixture.listeners) listener();
    });
    expect(submit.getAttribute("aria-disabled")).toBe("true");
    expect(input.value).toBe("My unsent phone answer 日本語");
    act(() => {
      fixture.current = true;
      for (const listener of fixture.listeners) listener();
    });
    expect(submit.getAttribute("aria-disabled")).not.toBe("true");
    expect(send).not.toHaveBeenCalled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    for (const label of ["Submit", "Dismiss"]) {
      const bounds = view.getByRole("button", { name: label }).getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
    }
    await page.screenshot({
      path: `../../../../../../../../output/experience-improvements-20261016/phone/restart-${width}-${height}-${scale}.png`,
    });
    await act(async () => submit.click());
    expect(send).toHaveBeenCalledExactlyOnceWith(
      "agent",
      "question",
      expect.objectContaining({
        behavior: "allow",
        updatedInput: expect.objectContaining({
          answers: {
            Approach: "Keep the existing workflow, My unsent phone answer 日本語",
            [prompt]: "Keep the existing workflow, My unsent phone answer 日本語",
          },
        }),
      }),
      15000,
      { answeredBy: "person" },
    );
  },
);
