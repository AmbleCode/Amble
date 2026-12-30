import { cleanup, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import ambleVersion from "../../../../amble-version.json";
import { TARGET_VERSION } from "./model";
import { TwoMachineAcceptancePanel } from "./panel";

const state = vi.hoisted(() => ({
  windowsVersion: "",
  theme: "light" as "light" | "dark",
  manyModels: false,
  windowsOnline: true,
  macOnline: true,
  windowsGeneration: 1,
  windowsWorkspaceError: false,
  workspaceGate: null as Promise<void> | null,
  fixtureReads: vi.fn(),
  readinessReads: vi.fn(),
  hostName: "Fixture Windows",
  copied: "",
  createAgent: vi.fn(async () => {
    throw new Error("Browser fixture must not create an agent");
  }),
}));
const closePanel = () => undefined;

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-svg", () => vi.importActual("react-native-svg"));
vi.mock("react-native-unistyles", async () => {
  const React = await import("react");
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const current = () => (state.theme === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: state.theme, setTheme: () => undefined },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn(async (value: string) => {
    state.copied = value;
  }),
}));

vi.mock("@/runtime/host-runtime", () => {
  function client(serverId: string) {
    return {
      getConnectionRoute: () => ({ type: serverId === "mac" ? "directTcp" : "relay" }),
      fetchWorkspaces: async () => {
        state.readinessReads(serverId);
        if (serverId === "windows") {
          await state.workspaceGate;
          if (state.windowsWorkspaceError)
            throw new Error("private-path-and-token-must-stay-private");
        }
        return {
          entries: [
            {
              id: `disposable-${serverId}`,
              projectDisplayName: "Disposable",
              title: "Acceptance fixture",
              name: "fixture",
              projectRootPath: `/approved/${serverId}`,
              workspaceDirectory: `/approved/${serverId}`,
            },
          ],
          pageInfo: { hasMore: false, nextCursor: null },
        };
      },
      listAvailableProviders: async () => ({
        error: null,
        providers: [{ provider: "codex", available: true, error: null }],
      }),
      getProvidersSnapshot: async () => {
        state.fixtureReads(serverId);
        return {
          entries: [
            {
              provider: "codex",
              enabled: true,
              status: "ready",
              models: state.manyModels
                ? Array.from({ length: 120 }, (_, index) => ({
                    id: `fixture-model-${index}`,
                    label: `Fixture model ${index}`,
                    isSelectable: true,
                  }))
                : [{ id: "fixture-model", label: "Fixture model", isSelectable: true }],
            },
            ...(state.manyModels && serverId === "mac"
              ? [
                  {
                    provider: "remote-windows",
                    label: "Fixture Windows",
                    enabled: true,
                    status: "ready",
                    models: [
                      { id: "opencode/big-pickle", label: "Big Pickle", isSelectable: true },
                    ],
                  },
                ]
              : []),
          ],
        };
      },
      getDaemonConfig: async () => ({
        config: {
          providers:
            state.manyModels && serverId === "mac"
              ? {
                  "remote-windows": {
                    extends: "remote",
                    remoteModels: [
                      {
                        sourceServerId: "windows",
                        provider: "opencode",
                        model: "opencode/big-pickle",
                      },
                    ],
                  },
                }
              : {},
        },
      }),
      createAgent: state.createAgent,
    };
  }
  const clients = { mac: client("mac"), windows: client("windows") };
  return {
    useHosts: () => [
      { serverId: "mac", label: "Fixture Mac", platform: "macos" },
      { serverId: "windows", label: state.hostName, platform: "windows" },
    ],
    getHostRuntimeStore: () => ({
      getSnapshot: (serverId: "mac" | "windows") => ({
        client: clients[serverId],
        clientGeneration: serverId === "windows" ? state.windowsGeneration : 1,
        connectionStatus:
          (serverId === "windows" && !state.windowsOnline) ||
          (serverId === "mac" && !state.macOnline)
            ? "offline"
            : "online",
        activeConnection: { type: serverId === "mac" ? "directTcp" : "relay" },
      }),
    }),
  };
});

vi.mock("@/stores/session-store", () => {
  const getState = () => ({
    sessions: {
      mac: {
        serverInfo: {
          version: ambleVersion.version,
          platform: "macos",
          features: { streamWholeDesktop: true, remoteModels: true },
        },
      },
      windows: {
        serverInfo: {
          version: state.windowsVersion,
          platform: "windows",
          features: { streamWholeDesktop: true, remoteModels: true },
        },
      },
    },
  });
  const useSessionStore = Object.assign(
    <T,>(selector?: (value: ReturnType<typeof getState>) => T) =>
      selector ? selector(getState()) : getState(),
    { getState },
  );
  return { useSessionStore };
});

beforeEach(() => {
  state.windowsVersion = ambleVersion.version;
  state.theme = "light";
  state.manyModels = false;
  state.windowsOnline = true;
  state.macOnline = true;
  state.windowsGeneration = 1;
  state.windowsWorkspaceError = false;
  state.workspaceGate = null;
  state.fixtureReads.mockClear();
  state.readinessReads.mockClear();
  state.hostName = "Fixture Windows";
  state.copied = "";
  state.createAgent.mockClear();
});
afterEach(cleanup);

test.each([
  [1280, 844],
  [390, 844],
  [320, 568],
])("runner controls fit the %ipx by %ipx themed browser surface", async (width, height) => {
  state.theme = width === 1280 ? "dark" : "light";
  await page.viewport(width, height);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("Ready for live checks", { exact: true })).toBeVisible();
  await expect.element(page.getByText("9 of 9 passed", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText(`Readiness for Amble ${ambleVersion.version}`, { exact: false }))
    .toBeVisible();
  await expect.element(page.getByTestId("two-machine-live-runner")).not.toBeInTheDocument();
  expect(state.readinessReads).toHaveBeenCalledTimes(2);
  expect(state.fixtureReads).not.toHaveBeenCalled();
  await page.screenshot({
    path: `../../../../.vitest-screenshots/two-machine-runner-${width}.png`,
  });
  await page.getByTestId("two-machine-advanced-toggle").click();
  await page.getByTestId("two-machine-technical-toggle").click();
  await expect.element(page.getByText(/dispatch-A-to-B: not-run/)).toBeVisible();
  await page.getByTestId("two-machine-technical-toggle").click();
  await expect.element(page.getByRole("button", { name: /Run dispatch-A-to-B/ })).toBeVisible();
  if (width === 320) {
    await page.getByRole("button", { name: "Record blocked for offline-peer" }).click();
    await page.getByRole("button", { name: "Computer A architecture x64" }).click();
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  expect(state.createAgent).not.toHaveBeenCalled();
});

test.each(["0.1.5", "0.1.3.5"])(
  "blocked %s readiness and manual evidence remain honest without a provider call",
  async (version) => {
    state.windowsVersion = version;
    await page.viewport(390, 844);
    render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
    await expect.element(page.getByText("8 of 9 passed", { exact: true })).toBeVisible();
    await expect
      .element(
        page.getByText(`Install Amble ${TARGET_VERSION} on this computer, then check again.`, {
          exact: true,
        }),
      )
      .toBeVisible();
    await page.getByTestId("two-machine-advanced-toggle").click();
    await expect
      .element(
        page.getByText(`Live agent runs require two online ${TARGET_VERSION} hosts`, {
          exact: false,
        }),
      )
      .toBeVisible();
    expect(document.body.textContent).not.toContain("0.1.3.5 hosts");
    expect(document.body.textContent).not.toContain("running 0.1.3.5");
    await expect.element(page.getByRole("button", { name: /Run dispatch-A-to-B/ })).toBeDisabled();

    await page.getByRole("button", { name: "Record observed pass for pairing-A-to-B" }).click();
    await expect
      .element(page.getByText(/Enter an 8–48 character opaque evidence record ID/))
      .toBeVisible();
    await page.getByRole("button", { name: "Record blocked for offline-peer" }).click();
    await expect.element(page.getByText(/offline-peer: Record blocked/)).not.toBeInTheDocument();
    await page
      .getByRole("button", { name: "Record computer A installed artifact identity" })
      .click();
    await expect
      .element(
        page.getByText(/Enter an 8–48 character opaque evidence record ID for installed identity/),
      )
      .toBeVisible();
    await page
      .getByRole("textbox", { name: "Evidence record ID for operator observations" })
      .fill("QA-AB-20260922");
    await page.getByRole("button", { name: "Record observed pass for pairing-A-to-B" }).click();
    await page.getByRole("button", { name: "Record blocked for offline-peer" }).click();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/two-machine-runner-manual-${version}-390.png`,
    });
    await page.getByRole("button", { name: "Copy redacted report" }).click();
    await waitFor(() => expect(state.copied.length).toBeGreaterThan(0));
    expect(JSON.parse(state.copied).targetVersion).toBe(ambleVersion.version);
    expect(JSON.parse(state.copied).machines).toMatchObject([
      { alias: "A", hostId: "mac" },
      { alias: "B", hostId: "windows" },
    ]);
    const checks = JSON.parse(state.copied).checks as {
      id: string;
      status: string;
      evidence?: string[];
      evidenceRef?: string;
    }[];
    expect(checks.find((check) => check.id === "version-B")?.status).toBe("blocked");
    expect(checks.find((check) => check.id === "pairing-A-to-B")).toMatchObject({
      status: "pass",
      evidence: ["OPERATOR_ATTESTED"],
      evidenceRef: "QA-AB-20260922",
    });
    expect(checks.find((check) => check.id === "offline-peer")).toMatchObject({
      status: "blocked",
      evidence: ["OPERATOR_CLASSIFIED"],
      evidenceRef: "QA-AB-20260922",
    });
    expect(state.createAgent).not.toHaveBeenCalled();
  },
);

test.each([
  [1280, 844, "light"],
  [1280, 844, "dark"],
  [320, 568, "light"],
  [320, 568, "dark"],
] as const)(
  "lending operator controls remain visible at %ipx x %ipx in %s",
  async (width, height, theme) => {
    state.theme = theme;
    await page.viewport(width, height);
    render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
    await expect.element(page.getByText("Ready for live checks", { exact: true })).toBeVisible();
    await page.getByTestId("two-machine-advanced-toggle").click();
    await page
      .getByRole("textbox", { name: "Evidence record ID for operator observations" })
      .fill("QA-LENDING-UI-1");
    await page.getByRole("button", { name: "Record blocked for lending-granted-A-on-B" }).click();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/model-lending-operator-${width}-${theme}.png`,
    });
    await page.getByRole("button", { name: "Copy redacted report" }).click();
    await waitFor(() => expect(state.copied.length).toBeGreaterThan(0));
    expect(
      JSON.parse(state.copied).checks.find(
        (check: { id: string }) => check.id === "lending-granted-A-on-B",
      ),
    ).toMatchObject({
      status: "blocked",
      evidenceRef: "QA-LENDING-UI-1",
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    expect(state.createAgent).not.toHaveBeenCalled();
  },
);

test("installed identity pass requires linked operator evidence", async () => {
  await page.viewport(1280, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await page.getByTestId("two-machine-advanced-toggle").click();
  await page
    .getByRole("textbox", { name: "Evidence record ID for operator observations" })
    .fill("QA-IDENTITY-1");
  for (const alias of ["A", "B"] as const) {
    await page.getByRole("button", { name: `Computer ${alias} architecture x64` }).click();
    await page
      .getByRole("textbox", { name: `Computer ${alias} installed artifact SHA-256` })
      .fill(alias === "A" ? "a".repeat(64) : "b".repeat(64));
    await page
      .getByRole("button", { name: `Record computer ${alias} installed artifact identity` })
      .click();
  }
  await page.getByTestId("two-machine-advanced-toggle").click();
  await expect.element(page.getByTestId("two-machine-live-runner")).not.toBeVisible();
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect.element(page.getByText("Ready for live checks", { exact: true })).toBeVisible();
  await page.getByTestId("two-machine-advanced-toggle").click();
  await expect
    .element(page.getByRole("textbox", { name: "Evidence record ID for operator observations" }))
    .toHaveValue("QA-IDENTITY-1");
  await page.getByRole("button", { name: "Copy redacted report" }).click();
  await waitFor(() => expect(state.copied.length).toBeGreaterThan(0));
  const report = JSON.parse(state.copied);
  expect(
    report.checks.find((check: { id: string }) => check.id === "installed-artifact-identity"),
  ).toMatchObject({
    status: "pass",
    evidenceRef: "QA-IDENTITY-1",
  });
  expect(report.reportId).toMatch(/^[a-z0-9-]{20,48}$/);
});

test("remote model remains reachable after a long local model catalog", async () => {
  state.manyModels = true;
  await page.viewport(1280, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await page.getByTestId("two-machine-advanced-toggle").click();
  await page.getByRole("button", { name: "Refresh workspaces and models" }).click();
  await page
    .getByRole("textbox", { name: "Computer A provider and model search" })
    .fill("Big Pickle");
  await page.getByRole("button", { name: "Select Fixture Windows / Big Pickle (remote)" }).click();
  await expect
    .element(page.getByRole("button", { name: "Computer A provider and model" }))
    .toHaveTextContent("Fixture Windows / Big Pickle (remote)");
  expect(state.createAgent).not.toHaveBeenCalled();
});

test("progress appears per computer and stopping ignores late results", async () => {
  let finish: () => void = () => undefined;
  state.workspaceGate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.viewport(390, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("1 of 2 checked", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Stop check", exact: true }).click();
  finish();
  await expect.element(page.getByText("Check stopped", { exact: true })).toBeVisible();
  await expect.element(page.getByTestId("two-machine-advanced-toggle")).not.toBeInTheDocument();
  state.workspaceGate = null;
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect.element(page.getByText("9 of 9 passed", { exact: true })).toBeVisible();
  expect(state.createAgent).not.toHaveBeenCalled();
});

test("changing the pair discards pending results", async () => {
  let finish: () => void = () => undefined;
  state.workspaceGate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.viewport(1280, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("1 of 2 checked", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Computer A", exact: true }).click();
  await page
    .getByRole("option", { name: "Fixture Windows", exact: true })
    .or(page.getByRole("button", { name: "Fixture Windows", exact: true }))
    .click();
  finish();
  await expect
    .element(page.getByText("Choose two different computers.", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Check again", exact: true }))
    .toBeDisabled();
  await expect.element(page.getByText("9 of 9 passed", { exact: true })).not.toBeInTheDocument();
  expect(state.createAgent).not.toHaveBeenCalled();
});

test("offline and unavailable reads explain recovery without leaking host errors", async () => {
  state.windowsOnline = false;
  await page.viewport(390, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("4 of 9 passed", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText(/Reconnect this computer, then check again/))
    .toBeInTheDocument();
  expect(state.readinessReads).toHaveBeenCalledTimes(1);
  state.windowsOnline = true;
  state.windowsWorkspaceError = true;
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect.element(page.getByText("8 of 9 passed", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText("Could not read workspaces. Check project access and try again.", {
        exact: true,
      }),
    )
    .toBeInTheDocument();
  await page.getByRole("button", { name: "Copy redacted report" }).click();
  await waitFor(() => expect(state.copied.length).toBeGreaterThan(0));
  expect(state.copied).not.toContain("private-path-and-token");
  expect(document.body.textContent).not.toContain("private-path-and-token");
  expect(state.createAgent).not.toHaveBeenCalled();
  await page.screenshot({ path: "../../../../.vitest-screenshots/two-machine-recovery-390.png" });
});

test("long computer names fit at 320px", async () => {
  state.hostName = "Windows computer with a very long name for the shared acceptance workspace";
  await page.viewport(320, 568);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("9 of 9 passed", { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  const card = document.querySelector('[data-testid="two-machine-computer-B"]');
  expect(card?.scrollWidth).toBeLessThanOrEqual(card?.clientWidth ?? 0);
  // Nothing around the computer card scrolls sideways, up to the page itself.
  expect(card).not.toBeNull();
  for (let node = card!.parentElement!; node !== document.body; node = node.parentElement!) {
    expect(node.scrollWidth).toBeLessThanOrEqual(Math.max(node.clientWidth, 320));
  }
  await page.screenshot({ path: "../../../../.vitest-screenshots/two-machine-long-name-320.png" });
});

test("a computer disconnecting while its peer is pending cannot appear ready", async () => {
  let finish: () => void = () => undefined;
  state.workspaceGate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.viewport(390, 844);
  render(<TwoMachineAcceptancePanel primaryServerId="mac" onClose={closePanel} />);
  await expect.element(page.getByText("1 of 2 checked", { exact: true })).toBeVisible();
  state.macOnline = false;
  finish();
  await expect.element(page.getByText("4 of 9 passed", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("Ready for live checks", { exact: true }))
    .not.toBeInTheDocument();
});
