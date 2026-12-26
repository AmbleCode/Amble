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
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { useSessionStore } from "@/stores/session-store";
import { pendingInputIdentity, retirePendingInputModels } from "./model";
import {
  APPROVAL_ARRIVAL_GUARD_MS,
  approvalArrivalGuard,
} from "@/features/safety/approval-arrival";
import { PendingInputAnswerInPlace } from "./answer-in-place";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/features/account-billing/account/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/account-billing/account/session")>()),
  getAccountBridge: () => ({ request: async () => ({ phase: "connected", userId: "account-a" }) }),
  subscribeAccountSession: () => () => {},
}));
vi.mock("@/utils/app-visibility", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/app-visibility")>()),
  getIsAppActivelyVisible: () => true,
}));
vi.mock("@/runtime/host-runtime", async () => {
  const { useSessionStore: sessions } = await import("@/stores/session-store");
  const client = () => sessions.getState().sessions["activity-host"]?.client ?? null;
  const runtime = {
    getHosts: () => [],
    isHostRegistryLoaded: () => true,
    getSnapshot: () => ({
      client: client(),
      clientGeneration: 1,
      connectionEpoch: 1,
      connectionStatus: "online",
    }),
    hasCurrentAgentSnapshot: () => true,
    subscribe: () => () => {},
    subscribeHostList: () => () => {},
  };
  return {
    ...(await import("../../../../test-stubs/host-runtime")),
    getHostRuntimeStore: () => runtime,
    useHosts: () => [],
    useHostRuntimeClient: client,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeSnapshot: () => null,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const theme = (): Theme => lightTheme;
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: "xs" } }),
    UnistylesRuntime: { themeName: "light" },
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

const serverId = "activity-host";
const toast = { show: vi.fn(), copied: vi.fn(), error: vi.fn() };
function question(agentId: string, text: string): PendingPermission {
  return {
    key: `${agentId}:question`,
    agentId,
    request: {
      id: `${agentId}-question`,
      provider: "claude",
      kind: "question",
      name: "AskUserQuestion",
      input: {
        questions: [
          { header: "Day", question: text, options: [{ label: "Monday" }, { label: "Friday" }] },
        ],
      },
    },
  };
}
const mine = question("agent-1", "Which day should the report go out?");
const other = question("agent-2", "Which other thing should change?");

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let query: QueryClient | null = null;

async function mount(hydrated: boolean) {
  await page.viewport(360, 800);
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const send = vi.fn<DaemonClient["respondToPermissionAndWait"]>(
    async (agentId, requestId, resolution) => ({ agentId, requestId, resolution }),
  );
  const client = {
    isConnected: true,
    getLastServerInfoMessage: () => ({ serverId }),
    respondToPermissionAndWait: send,
  } as unknown as DaemonClient;
  const store = useSessionStore.getState();
  store.initializeSession(serverId, client, 1);
  store.setHasHydratedAgents(serverId, hydrated);
  store.updateSessionServerInfo(serverId, { serverId, hostname: null, version: null });
  store.setPendingPermissions(
    serverId,
    new Map([
      [mine.key, mine],
      [other.key, other],
    ]),
  );
  container = document.createElement("div");
  document.body.appendChild(container);
  query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(container);
  act(() =>
    root!.render(
      <QueryClientProvider client={query!}>
        <ToastApiProvider api={toast}>
          <PendingInputAnswerInPlace serverId={serverId} agentId="agent-1" />
        </ToastApiProvider>
      </QueryClientProvider>,
    ),
  );
  return { view: within(container), send };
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
});

test("stays closed until opened, then shows and answers only this agent's request", async () => {
  const { view, send } = await mount(true);
  const toggle = view.getByRole("button", { name: "Answer here" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(container!.textContent).not.toContain("Which day should the report go out?");
  expect(send).not.toHaveBeenCalled();

  await userEvent.click(toggle);
  expect(container!.textContent).toContain("Which day should the report go out?");
  expect(container!.textContent).not.toContain("Which other thing should change?");
  expect(send).not.toHaveBeenCalled();

  await userEvent.click(view.getByRole("radio", { name: /Friday/ }));
  await userEvent.click(view.getByRole("button", { name: "Submit" }));
  await expect.poll(() => send.mock.calls.length).toBe(1);
  expect(send.mock.calls[0]!.slice(0, 2)).toEqual(["agent-1", "agent-1-question"]);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
});

test("offers nothing before the computer's agent list has loaded", async () => {
  const { view } = await mount(false);
  expect(view.queryByRole("button", { name: "Answer here" })).toBeNull();
});

function command(id: string): PendingPermission {
  return {
    key: `agent-1:${id}`,
    agentId: "agent-1",
    request: { id, provider: "claude", kind: "tool", name: "Bash", title: id },
  };
}

function setPending(...permissions: PendingPermission[]) {
  act(() =>
    useSessionStore
      .getState()
      .setPendingPermissions(serverId, new Map(permissions.map((entry) => [entry.key, entry]))),
  );
}

const accepts = () => [
  ...container!.querySelectorAll<HTMLElement>('[data-testid="permission-request-accept"]'),
];
const held = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true";
const wait = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, APPROVAL_ARRIVAL_GUARD_MS + 50)));

test("an approval that has just appeared ignores taps, then takes them", async () => {
  const { view, send } = await mount(true);
  setPending(command("first"), command("second"));
  await userEvent.click(view.getByRole("button", { name: "Answer here" }));
  act(() => accepts()[0]!.click());
  expect(send).not.toHaveBeenCalled();
  await wait();
  expect(accepts().map(held)).toEqual([false, false]);

  // The answered card leaves and the next one moves into its place: held again.
  setPending(command("second"));
  act(() => accepts()[0]!.click());
  expect(send).not.toHaveBeenCalled();
  await wait();
  await userEvent.click(accepts()[0]!);
  await expect.poll(() => send.mock.calls.length).toBe(1);
  expect(send.mock.calls[0]!.slice(0, 2)).toEqual(["agent-1", "second"]);
});

test("an approval the person opens after it has waited is live at once", async () => {
  const { view } = await mount(true);
  const waiting = command("long-waiting");
  setPending(waiting);
  approvalArrivalGuard.noteKnown(pendingInputIdentity(serverId, waiting));
  await wait();
  await userEvent.click(view.getByRole("button", { name: "Answer here" }));
  expect(accepts().map(held)).toEqual([false]);
});
