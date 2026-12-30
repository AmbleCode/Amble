import React from "react";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import type {
  HarnessExperimentKind,
  HarnessExperimentSelectionSnapshot,
  HarnessExperimentSnapshot,
} from "@getpaseo/protocol/harness-experiments";
import { HarnessExperimentsSection } from "./section";

const fixture = vi.hoisted(() => {
  const snapshot = (projectId = "p1", enabled = false): HarnessExperimentSnapshot => ({
    projectId,
    enabled,
    version: 1,
    supportedRuntimes: ["amble-ai", "remote-model"],
    lastReport: null,
  });
  const selectionSnapshot = (
    projectId = "p1",
    enabled = false,
    harness: HarnessExperimentKind = "adaptive",
  ): HarnessExperimentSelectionSnapshot => ({
    ...snapshot(projectId, enabled),
    version: 2,
    harness,
    projectHarness: enabled ? harness : null,
    projectOccupied: false,
  });
  const client = {
    getHarnessExperiment: vi.fn(async (id: string) => snapshot(id)),
    setHarnessExperiment: vi.fn(async (id: string, input: { enabled: boolean }) =>
      snapshot(id, input.enabled),
    ),
    getHarnessExperimentSelection: vi.fn(async (id: string) => selectionSnapshot(id)),
    setHarnessExperimentSelection: vi.fn(
      async (id: string, input: { enabled: boolean; harness: HarnessExperimentKind }) =>
        selectionSnapshot(id, input.enabled, input.harness),
    ),
  };
  return {
    client,
    snapshot,
    selectionSnapshot,
    visible: true,
    connected: true,
    supported: true,
    selectionSupported: false,
    owner: true,
    mode: "light" as "light" | "dark",
    acquire: vi.fn(() => vi.fn()),
    projects: new Map([
      [
        "p1",
        {
          projectId: "p1",
          projectDisplayName:
            "A project with a very long name that still needs a readable control on a narrow phone",
          projectCustomName: null,
        },
      ],
      ["p2", { projectId: "p2", projectDisplayName: "Second project", projectCustomName: null }],
    ]),
  };
});

// The real components use the product's actual light/dark tokens. The test
// adapter supplies those tokens to RN Web; a live preview validates Unistyles.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: undefined } }),
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("expo-router", () => ({ router: { push: vi.fn(), replace: vi.fn() } }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/settings/panel-visibility", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  usePanelVisible: () => fixture.visible,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "harnessExperimentSelection" ? fixture.selectionSupported : fixture.supported,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [
    { serverId: "s1", label: "Experiment computer" },
    { serverId: "s2", label: "Other computer" },
  ],
  getHostRuntimeStore: () => ({ acquireDirectoryDemand: fixture.acquire }),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        s1: {
          projects: fixture.projects,
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["workspace.read"] },
        },
        s2: {
          projects: fixture.projects,
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["workspace.read"] },
        },
      },
    }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
function mount() {
  return render(<HarnessExperimentsSection serverId="s1" />);
}
async function ready() {
  await expect
    .element(page.getByRole("switch", { name: "Try adaptive workflows for this project" }))
    .toBeEnabled();
}
async function selectionReady() {
  await expect.element(page.getByTestId("harness-experiment-selection-trigger")).toBeEnabled();
}
async function chooseHarness(harness: HarnessExperimentKind | "off") {
  await page.getByTestId("harness-experiment-selection-trigger").click();
  await page.getByTestId(`harness-choice-${harness}`).click();
  await expect.element(page.getByTestId(`harness-choice-${harness}`)).not.toBeInTheDocument();
}

beforeEach(() => {
  fixture.visible = true;
  fixture.connected = true;
  fixture.supported = true;
  fixture.selectionSupported = false;
  fixture.owner = true;
  fixture.mode = "light";
  fixture.client.getHarnessExperiment
    .mockReset()
    .mockImplementation(async (id: string) => fixture.snapshot(id));
  fixture.client.setHarnessExperiment
    .mockReset()
    .mockImplementation(async (id: string, input: { enabled: boolean }) =>
      fixture.snapshot(id, input.enabled),
    );
  fixture.client.getHarnessExperimentSelection
    .mockReset()
    .mockImplementation(async (id: string) => fixture.selectionSnapshot(id));
  fixture.client.setHarnessExperimentSelection
    .mockReset()
    .mockImplementation(
      async (id: string, input: { enabled: boolean; harness: HarnessExperimentKind }) =>
        fixture.selectionSnapshot(id, input.enabled, input.harness),
    );
  fixture.acquire.mockClear();
  document.body.style.margin = "0";
});
afterEach(cleanup);

describe("Adaptive workflows experimental settings", () => {
  it("loads default-off consent and explains scope and extra inference before enabling", async () => {
    mount();
    await ready();
    await expect.element(page.getByText("Experimental", { exact: true })).toBeVisible();
    await expect
      .element(page.getByText("Up to two extra model calls", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Applies only to the selected project on Experiment computer."))
      .toBeVisible();
    expect(fixture.client.setHarnessExperiment).not.toHaveBeenCalled();
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("shows pending persistence and acknowledges on/off only after host confirmation", async () => {
    const save = deferred<HarnessExperimentSnapshot>();
    fixture.client.setHarnessExperiment.mockReturnValueOnce(save.promise);
    mount();
    await ready();
    await page.getByRole("switch").click();
    await expect.element(page.getByText("Saving…", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    save.resolve(fixture.snapshot("p1", true));
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    await page.getByRole("switch").click();
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(fixture.client.setHarnessExperiment.mock.calls).toEqual([
      ["p1", { enabled: true }],
      ["p1", { enabled: false }],
    ]);
  });

  it("keeps an uncertain save disabled until a refresh confirms actual state", async () => {
    fixture.client.setHarnessExperiment.mockRejectedValueOnce(new Error("uncertain write SECRET"));
    mount();
    await ready();
    await page.getByRole("switch").click();
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("The change could not be confirmed");
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
    fixture.client.getHarnessExperiment.mockResolvedValueOnce(fixture.snapshot("p1", true));
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(document.body.textContent).not.toContain("SECRET");
  });

  it.each(["unsupported", "owner", "offline"] as const)(
    "explains %s without attempting an RPC",
    async (reason) => {
      if (reason === "unsupported") fixture.supported = false;
      if (reason === "owner") {
        fixture.owner = false;
        // The host intentionally withholds capability advertising from non-Owners.
        fixture.supported = false;
      }
      if (reason === "offline") fixture.connected = false;
      mount();
      await expect.element(page.getByRole("switch")).toHaveAttribute("aria-disabled", "true");
      expect(fixture.client.getHarnessExperiment).not.toHaveBeenCalled();
      expect(fixture.client.setHarnessExperiment).not.toHaveBeenCalled();
      const messages = {
        unsupported: "Update Amble",
        owner: "Only people with Full Access can enable experimental workflows.",
        offline: "Connect to this computer",
      };
      expect(document.body.textContent).toContain(messages[reason]);
    },
  );

  it("fences an old project reply while selecting through the real project picker", async () => {
    const old = deferred<HarnessExperimentSnapshot>();
    fixture.client.getHarnessExperiment.mockReturnValueOnce(old.promise);
    mount();
    await page.getByTestId("harness-experiment-project-trigger").click();
    await page.getByTestId("harness-project-p2").click();
    await ready();
    old.resolve(fixture.snapshot("p1", true));
    await expect.element(page.getByRole("switch")).toHaveAttribute("aria-checked", "false");
    await page.getByRole("switch").click();
    await expect.poll(() => fixture.client.setHarnessExperiment.mock.calls[0]?.[0]).toBe("p2");
  });

  it("does not fetch while hidden and reacquires the setting when shown", async () => {
    fixture.visible = false;
    const view = mount();
    expect(fixture.client.getHarnessExperiment).not.toHaveBeenCalled();
    expect(fixture.acquire).not.toHaveBeenCalled();
    fixture.visible = true;
    view.rerender(<HarnessExperimentsSection serverId="s1" />);
    await ready();
    expect(fixture.client.getHarnessExperiment).toHaveBeenCalledTimes(1);
  });

  it("distinguishes a selected evidence profile from measured answer quality", async () => {
    fixture.client.getHarnessExperiment.mockResolvedValueOnce({
      ...fixture.snapshot(),
      lastReport: {
        outcome: "candidate",
        proposals: 2,
        evaluations: 2,
        evidenceItems: 8,
        elapsedMs: 50,
      },
    });
    mount();
    await ready();
    await expect
      .element(page.getByText("Last run: Source evidence profile selected"))
      .toBeVisible();
    await expect
      .element(page.getByText("Evidence checks measure source retention", { exact: false }))
      .toBeVisible();
  });

  it("keeps the adaptive switch on older hosts and explains how to get Harness²", async () => {
    mount();
    await ready();
    await expect
      .element(
        page.getByText("Update Amble on this computer to choose the separate Harness² experiment."),
      )
      .toBeVisible();
    expect(fixture.client.getHarnessExperimentSelection).not.toHaveBeenCalled();
    expect(fixture.client.setHarnessExperimentSelection).not.toHaveBeenCalled();
  });

  it("offers separate default-off harnesses and switches the selected harness atomically", async () => {
    fixture.selectionSupported = true;
    mount();
    await selectionReady();
    await expect
      .element(page.getByRole("button", { name: "Test harness (Off)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText("One test harness can be enabled per project.", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Answer-quality gains have not been established.", { exact: false }))
      .toBeVisible();
    await chooseHarness("harness2");
    await expect
      .element(
        page.getByRole("button", { name: "Test harness (Harness² optimization)", exact: true }),
      )
      .toBeVisible();
    await chooseHarness("adaptive");
    await expect
      .element(
        page.getByRole("button", { name: "Test harness (Adaptive source workflow)", exact: true }),
      )
      .toBeVisible();
    await chooseHarness("off");
    await expect
      .element(page.getByRole("button", { name: "Test harness (Off)", exact: true }))
      .toBeVisible();
    expect(fixture.client.setHarnessExperimentSelection.mock.calls).toEqual([
      ["p1", { harness: "harness2", enabled: true }],
      ["p1", { harness: "adaptive", enabled: true }],
      ["p1", { harness: "adaptive", enabled: false }],
    ]);
    expect(fixture.client.getHarnessExperiment).not.toHaveBeenCalled();
    expect(fixture.client.setHarnessExperiment).not.toHaveBeenCalled();
  });

  it("retains the acknowledged harness while a selection save is pending", async () => {
    fixture.selectionSupported = true;
    const save = deferred<HarnessExperimentSelectionSnapshot>();
    fixture.client.setHarnessExperimentSelection.mockReturnValueOnce(save.promise);
    mount();
    await selectionReady();
    await chooseHarness("harness2");
    await expect.element(page.getByText("Saving…", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Test harness (Off)", exact: true }))
      .toBeDisabled();
    save.resolve(fixture.selectionSnapshot("p1", true, "harness2"));
    await expect
      .element(
        page.getByRole("button", { name: "Test harness (Harness² optimization)", exact: true }),
      )
      .toBeEnabled();
  });

  it("shows another connection's occupancy without enabling or identifying its consent", async () => {
    fixture.selectionSupported = true;
    fixture.client.getHarnessExperimentSelection.mockResolvedValueOnce({
      ...fixture.selectionSnapshot(),
      projectHarness: "harness2",
      projectOccupied: true,
    });
    mount();
    await expect
      .element(page.getByText("Another connection has a test harness enabled", { exact: false }))
      .toBeVisible();
    await expect.element(page.getByTestId("harness-experiment-selection-trigger")).toBeDisabled();
    expect(fixture.client.setHarnessExperimentSelection).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await selectionReady();
    await chooseHarness("harness2");
    await expect.poll(() => fixture.client.setHarnessExperimentSelection.mock.calls.length).toBe(1);
  });

  it("recovers a competing selection conflict through Refresh", async () => {
    fixture.selectionSupported = true;
    fixture.client.setHarnessExperimentSelection.mockRejectedValueOnce(
      new Error("HARNESS_EXPERIMENT_CONFLICT"),
    );
    mount();
    await selectionReady();
    await chooseHarness("harness2");
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Another connection enabled a test harness for this project");
    await expect.element(page.getByTestId("harness-experiment-selection-trigger")).toBeDisabled();
    expect(document.body.textContent).not.toContain("HARNESS_EXPERIMENT_CONFLICT");
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await selectionReady();
  });

  for (const mode of ["light", "dark"] as const)
    for (const width of [320, 1000]) {
      it(`${mode} ${width}px keeps the real controls and long project name in bounds`, async () => {
        fixture.mode = mode;
        await page.viewport(width, 1000);
        const view = mount();
        await ready();
        const palette = await import("@/styles/theme");
        document.body.style.backgroundColor = (
          mode === "light" ? palette.lightTheme : palette.darkTheme
        ).colors.surface0;
        const root = view.getByTestId("harness-experiments-settings");
        expect(root.scrollWidth).toBeLessThanOrEqual(width);
        const control = view.getByRole("switch").getBoundingClientRect();
        expect(control.left).toBeGreaterThanOrEqual(0);
        expect(control.right).toBeLessThanOrEqual(width);
        expect(control.height).toBeGreaterThanOrEqual(28);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/harness-experiments-${mode}-${width}.png`,
        });
        fireEvent.keyDown(view.getByRole("switch"), { key: " " });
      });
    }

  for (const mode of ["light", "dark"] as const)
    for (const width of [320, 1000]) {
      it(`Harness² ${mode} ${width}px keeps selection, cost and recovery readable`, async () => {
        fixture.selectionSupported = true;
        fixture.mode = mode;
        fixture.client.getHarnessExperimentSelection.mockResolvedValueOnce(
          fixture.selectionSnapshot("p1", true, "harness2"),
        );
        await page.viewport(width, 1200);
        const view = mount();
        await selectionReady();
        const palette = await import("@/styles/theme");
        document.body.style.backgroundColor = (
          mode === "light" ? palette.lightTheme : palette.darkTheme
        ).colors.surface0;
        const root = view.getByTestId("harness-experiments-settings");
        expect(root.scrollWidth).toBeLessThanOrEqual(width);
        const control = view
          .getByTestId("harness-experiment-selection-trigger")
          .getBoundingClientRect();
        expect(control.left).toBeGreaterThanOrEqual(0);
        expect(control.right).toBeLessThanOrEqual(width);
        expect(control.height).toBeGreaterThanOrEqual(28);
        await expect
          .element(page.getByText("Up to two extra model calls", { exact: false }))
          .toBeVisible();
        await page.screenshot({
          path: `../../../../../../../output/harness2-20261020/ui/harness2-${mode}-${width}.png`,
        });
      });
    }
});
