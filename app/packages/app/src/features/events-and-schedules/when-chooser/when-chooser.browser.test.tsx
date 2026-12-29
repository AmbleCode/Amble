/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the chooser with fresh props per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  EventResponsibilityClaim,
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
} from "@getpaseo/protocol/event-responsibilities";
import type {
  EventTriggerViewWire,
  EventTriggersRequest,
  EventTriggersResult,
} from "@getpaseo/protocol/event-triggers";
import { useSessionStore } from "@/stores/session-store";
import { WhenChooserSheet } from "./chooser-sheet";

const HOST_ID = "host-1";
const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "proj-1";
const WORKSPACE_ID = "ws-1";
const PROPOSAL_ID = "a".repeat(64);
const TOKEN = "amble_wh_TOKEN-abcdefghijklmnopqrstuvwxyz0123456789ABC";
const SIGNING = "whsec_SIGNING-abcdefghijklmnopqrstuvwxyz0123456789ABCDE=";

const state = vi.hoisted(() => ({
  eventTriggersSupported: true,
  eventResponsibilitiesSupported: true,
  triggers: [] as EventTriggerViewWire[],
  triggerCalls: [] as EventTriggersRequest[],
  responsibilityEnabled: false,
  proposalState: "review" as "review" | "handed_off",
  responsibilityCalls: [] as string[],
}));

const mockClient = {
  async eventTriggers(request: EventTriggersRequest): Promise<EventTriggersResult> {
    state.triggerCalls.push(request);
    if (request.action === "create") {
      const id = "t-webhook-1";
      state.triggers = [
        ...state.triggers,
        {
          id,
          agentId: request.agentId,
          name: request.name,
          instruction: request.instruction,
          mode: request.mode,
          source:
            request.source.kind === "webhook"
              ? { kind: "webhook" }
              : {
                  kind: "vendor",
                  provider: request.source.provider,
                  events: request.source.events,
                  filters: request.source.filters,
                  senders: request.source.senders,
                  hasSecret: true,
                },
          state: "paused",
          expiresAt: "2026-12-31T00:00:00.000Z",
          deliveries: 0,
          last: null,
        },
      ];
      return {
        type: "triggers",
        triggers: state.triggers,
        issued:
          request.source.kind === "webhook"
            ? {
                id,
                path: "/api/schedule-webhooks/receive/11111111-2222-4333-8444-555555555555",
                token: TOKEN,
                signingSecret: SIGNING,
              }
            : { id, path: "/api/schedule-webhooks/receive/66666666-2222-4333-8444-555555555555" },
      };
    }
    return { type: "triggers", triggers: state.triggers };
  },
  async eventResponsibilitySnapshot(
    scope: EventResponsibilityScope,
  ): Promise<EventResponsibilitySnapshot> {
    state.responsibilityCalls.push(`snapshot:${scope.scriptName}`);
    return {
      scope,
      enabled: state.responsibilityEnabled,
      availability: state.responsibilityEnabled ? "listening" : "disabled",
      proposals: [
        {
          id: PROPOSAL_ID,
          executionId: "exec-1",
          exitCode: 1,
          observedAt: Date.now(),
          state: state.proposalState,
        },
      ],
      monitoring: "connected_session",
      offlinePolicy: "Offline failures are not replayed.",
    };
  },
  async eventResponsibilitySetEnabled(
    input: EventResponsibilityScope & { enabled: boolean },
  ): Promise<EventResponsibilitySnapshot> {
    state.responsibilityCalls.push(`enable:${input.enabled}`);
    state.responsibilityEnabled = input.enabled;
    return this.eventResponsibilitySnapshot(input);
  },
  async eventResponsibilityClaim(
    input: EventResponsibilityScope & { proposalId: string },
  ): Promise<EventResponsibilityClaim> {
    state.responsibilityCalls.push(`claim:${input.proposalId}`);
    state.proposalState = "handed_off";
    return {
      proposalId: input.proposalId,
      workspaceId: input.workspaceId,
      prompt: "Script test exited with code 1. Inspect the failure.",
    };
  },
};

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

vi.mock("@/runtime/host-runtime", () => {
  const noop = () => () => undefined;
  const fakeStore = {
    subscribe: noop,
    subscribeAll: noop,
    getVersion: () => 0,
    getSnapshot: () => null,
    getClient: () => mockClient,
    refreshDirectories: async () => undefined,
  };
  return {
    useHosts: () => [{ serverId: HOST_ID, label: "Workstation" }],
    useHostRuntimeClient: () => mockClient,
    getHostRuntimeStore: () => fakeStore,
    useHostRuntimeStore: () => fakeStore,
    useHostRuntimeSnapshot: () => null,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeConnectionStatuses: () => new Map(),
    useHostRuntimeLastError: () => null,
    useHostRuntimeIsDirectoryLoading: () => false,
    useHostRuntimeAgentDirectoryStatus: () => "ready",
    useHostRuntimeIsInitialConnectionPending: () => false,
    useHostRuntimeConnectionWarnings: () => [],
    useHostRuntimeHelloRejection: () => null,
    useHostsOnFirstConnection: () => new Set(),
    useHostRegistryStatus: () => "ready",
    useHostRegistryLoaded: () => true,
    useHostConfirmation: () => ({ confirmHost: async () => true }),
    useHostMutations: () => ({}),
    isHostRuntimeConnected: () => true,
    isHostRuntimeDirectoryLoading: () => false,
    HostRuntimeStoreProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});

vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: () => false,
  selectHostFeature: () => false,
  useHostFeature: (_serverId: string | null | undefined, feature: string) => {
    if (feature === "eventTriggers") return state.eventTriggersSupported;
    if (feature === "eventTriggerSenders") return true;
    if (feature === "eventResponsibilities") return state.eventResponsibilitiesSupported;
    return false;
  },
  useHostFeatureAvailability: () => null,
  useHostFeatureMap: () => new Map(),
  useHostFeatureAvailabilityMap: () => new Map(),
  onOnlineHostFeaturesChange: () => () => undefined,
}));

vi.mock("@/hooks/use-aggregated-agents", () => ({
  useAggregatedAgents: () => ({
    agents: [
      { id: AGENT_ID, serverId: HOST_ID, title: "Release helper", serverLabel: "Workstation" },
    ],
  }),
}));

vi.mock("@/components/adaptive-modal-sheet", () => ({
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  FULL_SHEET_SNAP_POINTS: ["92%"],
  AdaptiveTextInput: () => null,
  SheetBackground: () => null,
  SheetHandle: () => null,
  SheetDragArea: ({ children }: { children: React.ReactNode }) => children,
  SheetBottomInset: () => null,
  SheetHeaderIconButton: () => null,
  SheetHeaderMenuButton: () => null,
  SheetHeaderSubtitle: () => null,
  SheetHeaderView: () => null,
  InlineHeaderView: () => null,
  SheetFooter: ({ children }: { children: React.ReactNode }) => children,
  getCompactSheetKeyboardBehavior: () => "extend",
  AdaptiveModalSheet: ({
    header,
    children,
    testID,
  }: {
    header: {
      title: string;
      subtitle?: string;
      back?: { onPress(): void; accessibilityLabel?: string };
    };
    children: React.ReactNode;
    testID?: string;
  }) => (
    <div data-testid={testID}>
      <header>
        {header.back ? (
          <button
            type="button"
            aria-label={header.back.accessibilityLabel ?? "Back"}
            data-testid="when-chooser-back"
            onClick={header.back.onPress}
          >
            Back
          </button>
        ) : null}
        <h2 data-testid="when-chooser-title">{header.title}</h2>
        {header.subtitle ? <p>{header.subtitle}</p> : null}
      </header>
      {children}
    </div>
  ),
}));

let root: ReturnType<typeof createRegistriesRoot> | null = null;
let container: HTMLDivElement | null = null;

async function mount(onChooseTimer = vi.fn(), onClose = vi.fn()) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRegistriesRoot(container);
  await act(async () => {
    root?.render(
      <WhenChooserSheet visible onClose={onClose} onChooseTimer={onChooseTimer} />,
    );
  });
  return { onChooseTimer, onClose };
}

beforeEach(() => {
  state.eventTriggersSupported = true;
  state.eventResponsibilitiesSupported = true;
  state.triggers = [];
  state.triggerCalls = [];
  state.responsibilityEnabled = false;
  state.proposalState = "review";
  state.responsibilityCalls = [];
  useSessionStore.setState((prev) => ({
    sessions: {
      ...prev.sessions,
      [HOST_ID]: {
        ...(prev.sessions[HOST_ID] ?? {
          agents: new Map(),
          projects: new Map(),
          workspaces: new Map(),
          serverInfo: null,
        }),
        workspaces: new Map([
          [
            WORKSPACE_ID,
            {
              id: WORKSPACE_ID,
              projectId: PROJECT_ID,
              name: "main",
              title: "Amble",
              scripts: [{ scriptName: "test" }],
            } as never,
          ],
        ]),
      } as never,
    },
  }));
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
});

test("shows all four trigger choices and routes timer to ScheduleFormSheet", async () => {
  const { onChooseTimer, onClose } = await mount();
  await expect.element(page.getByTestId("when-chooser-title")).toHaveTextContent(
    "When should this happen?",
  );
  await expect.element(page.getByTestId("when-chooser-option-timer")).toBeVisible();
  await expect.element(page.getByTestId("when-chooser-option-event")).toBeVisible();
  await expect.element(page.getByTestId("when-chooser-option-failed-script")).toBeVisible();
  await expect.element(page.getByTestId("when-chooser-option-webhook")).toBeVisible();

  await userEvent.click(page.getByTestId("when-chooser-option-timer"));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onChooseTimer).toHaveBeenCalledTimes(1);
});

test("outside event choice scopes EventTriggerForm to vendor sources and navigates back", async () => {
  await mount();
  await userEvent.click(page.getByTestId("when-chooser-option-event"));
  await expect.element(page.getByTestId("when-chooser-event-step")).toBeVisible();
  await expect.element(page.getByTestId("event-trigger-form")).toBeVisible();

  await userEvent.click(page.getByTestId("event-trigger-source-button"));
  await expect.element(page.getByText("GitHub", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Linear", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Sentry", { exact: true })).toBeVisible();
  expect(page.getByText("Any webhook", { exact: true }).elements()).toHaveLength(0);

  await userEvent.click(page.getByText("GitHub", { exact: true }));
  await userEvent.click(page.getByTestId("when-chooser-back"));
  await expect.element(page.getByTestId("when-chooser-options")).toBeVisible();
});

test("webhook choice keeps one-time credentials visible after creation and notes IPC path", async () => {
  await mount();
  await userEvent.click(page.getByTestId("when-chooser-option-webhook"));
  await expect.element(page.getByTestId("when-chooser-webhook-step")).toBeVisible();
  await expect.element(page.getByTestId("when-chooser-webhook-ipc-note")).toBeVisible();

  await userEvent.fill(page.getByLabelText("Name"), "Deploy hook");
  await userEvent.fill(page.getByLabelText("What the Bot should do"), "Check the deploy.");
  await userEvent.click(page.getByTestId("event-trigger-mode-button"));
  await userEvent.click(page.getByText("Only look and tell me", { exact: true }));
  await userEvent.click(page.getByTestId("event-trigger-expiry-button"));
  await userEvent.click(page.getByText("7 days", { exact: true }));
  await userEvent.click(page.getByRole("button", { name: "Save event trigger" }));

  await expect.element(page.getByTestId("event-trigger-issued")).toBeVisible();
  await expect.element(page.getByTestId("event-trigger-issued-token")).toHaveTextContent(TOKEN);
  await expect
    .element(page.getByTestId("event-trigger-issued-signing"))
    .toHaveTextContent(SIGNING);
});

test("failed script choice shows capability gate when unsupported and manages snapshot/claim", async () => {
  state.eventResponsibilitiesSupported = false;
  await mount();
  await userEvent.click(page.getByTestId("when-chooser-option-failed-script"));
  await expect.element(page.getByTestId("when-chooser-scripts-unavailable")).toBeVisible();
  await act(async () => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;

  state.eventResponsibilitiesSupported = true;
  await mount();
  await userEvent.click(page.getByTestId("when-chooser-option-failed-script"));
  await expect.element(page.getByTestId("when-chooser-scripts-panel")).toBeVisible();
  await expect.element(page.getByTestId(`when-chooser-proposal-${PROPOSAL_ID}`)).toBeVisible();

  await userEvent.click(page.getByTestId("when-chooser-script-toggle"));
  expect(state.responsibilityCalls).toContain("enable:true");

  await userEvent.click(page.getByTestId(`when-chooser-proposal-claim-${PROPOSAL_ID}`));
  await expect.element(page.getByTestId("when-chooser-script-claimed")).toBeVisible();
  expect(state.responsibilityCalls).toContain(`claim:${PROPOSAL_ID}`);
});
