import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsSlackAssociation } from "./slack-association";
import { emptyDotsData } from "../model";

const state = vi.hoisted(() => ({
  mode: "light",
  workflowsSupported: false,
  listSlack: vi.fn(),
  workflows: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: state.confirm }));
vi.mock("../access", () => ({ useDotsAccess: () => "allowed" }));
vi.mock("@/runtime/host-runtime", () => {
  const client = { listSlackAgentConnections: state.listSlack, botWorkflows: state.workflows };
  const runtime = {
    getClient: () => client,
    getSnapshot: () => ({ connectionStatus: "connected" }),
  };
  return {
    useHostRuntimeConnectionStatus: () => "online",
    getHostRuntimeStore: () => runtime,
    isHostRuntimeConnected: () => true,
    useHostRuntimeClient: () => client,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeSnapshot: () => runtime.getSnapshot(),
    useHosts: () => [{ serverId: "host", label: "Selected computer" }],
  };
});
vi.mock("@/stores/session-store", async (importOriginal) => {
  const actual = await importOriginal<object>();
  const getState = () => ({
    sessions: {
      host: { serverInfo: { features: { botWorkflows: state.workflowsSupported } } },
    },
  });
  return {
    ...actual,
    useSessionStore: Object.assign((select: (value: object) => unknown) => select(getState()), {
      getState,
    }),
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? ""),
  }),
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
  ].map((name) => {
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(
        name === "ClipPath" ? "clipPath" : name.toLowerCase(),
        { ...props, "data-testid": testID },
        children,
      );
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  return {
    ...(await import("../../../../../test-stubs/react-native-svg-elements")),
    ...components,
    default: components.Svg,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (state.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles:
          | Record<string, unknown>
          | ((value: ReturnType<typeof theme>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (value: ReturnType<typeof theme>, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (value: ReturnType<typeof theme>, rt?: object) => object;
      }) {
        return (
          <Component
            {...props}
            {...mapping?.(theme(), { breakpoint: "md" })}
            {...uniProps?.(theme(), { breakpoint: "md" })}
          />
        );
      },
  };
});

test("Slack recovery survives refresh and remains available after its channel grant is removed", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.workflowsSupported = true;
  state.listSlack.mockReset().mockResolvedValue({ connections: [] });
  const binding = {
    connectionId: "connection",
    channelId: "CHAN",
    specialist: { dotId: "dot", name: "Writer", instructions: "Shared text" },
    revision: 1,
    enabled: true,
    updatedAt: 1,
  };
  state.workflows
    .mockReset()
    .mockResolvedValueOnce({
      bindings: [binding],
      recovery: [
        { connectionId: "connection", channelId: "CHAN", revision: 1, reason: "uncertain_change" },
      ],
      capacity: { used: 1, reserved: 0, limit: 1024 },
    })
    .mockResolvedValueOnce({
      bindings: [{ ...binding, revision: 3, enabled: false }],
      recovery: [],
      capacity: { used: 1, reserved: 0, limit: 1024 },
    })
    .mockResolvedValueOnce({
      bindings: [{ ...binding, revision: 4, enabled: false }],
      recovery: [],
      capacity: { used: 0, reserved: 0, limit: 1024 },
    });
  state.confirm.mockReset().mockResolvedValue(true);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<BotsSlackAssociation serverId="host" data={emptyDotsData()} dot={null} />),
    );
    expect(state.workflows).not.toHaveBeenCalled();
    await act(async () =>
      page.getByRole("button", { name: "Refresh approved channels", exact: true }).click(),
    );
    expect(container.textContent).toContain("Recovery required");
    expect(container.textContent).not.toContain("Active");
    await act(async () =>
      page.getByRole("button", { name: "Save paused state", exact: true }).click(),
    );
    expect(state.workflows).toHaveBeenNthCalledWith(2, {
      action: "recover_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 1,
    });
    expect(container.textContent).toContain("The paused state is saved");
    expect(container.textContent).not.toContain("Recovery required");
    await act(async () =>
      page
        .getByRole("button", { name: "Pause and retire old thread associations", exact: true })
        .click(),
    );
    expect(state.confirm).toHaveBeenCalledOnce();
    expect(state.workflows).toHaveBeenNthCalledWith(3, {
      action: "retire_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 3,
    });
    expect(container.textContent).toContain("Associations retired and the channel paused");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    state.workflowsSupported = false;
    vi.unstubAllGlobals();
  }
});
