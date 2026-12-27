import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { CloudWorkspaceBridgeRequest } from "@getpaseo/protocol/cloud-workspaces";
import { CloudComputersSettings } from "./settings";
import { createCloudWorkspacesBridgeClient } from "./client";
import {
  catalogFixture,
  computerFixture,
  deferred,
  listFixture,
  offerFixture,
} from "./testing/fixtures";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getDesktopDaemonStatus, shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { selectHostFeature } from "@/runtime/host-features";
import { setCloudProjectSyncForSource } from "./project-sync";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

const fixture = vi.hoisted(() => ({
  theme: "dark",
  compact: false,
  scale: 1,
  confirm: vi.fn(),
  openUrl: vi.fn(async (_url: string) => undefined),
  pair: vi.fn(),
  generation: 0,
  syncSource: null as string | null,
  sync: vi.fn(async (_input: { enabled: boolean; cloudComputerId: string }) => undefined),
  sessionListeners: new Set<(reason: "initial-discovery" | "retirement") => void>(),
}));
// Spies, not factories: a factory that loads the real module can wait on itself through an import
// loop, and the file never starts.
vi.mock("@/constants/layout", { spy: true });
vi.mocked(useIsCompactFormFactor).mockImplementation(() => fixture.compact);
vi.mock("@/features/account-billing/account", () => ({
  pairAccountHostOffer: fixture.pair,
  accountServiceConfiguration: () => null,
  isAccountSessionCurrent: (generation: number) => generation === fixture.generation,
  getAccountBridge: () => null,
  getAccountAccessToken: async () => null,
  getAccountSessionGeneration: () => fixture.generation,
  subscribeAccountSession: (listener: (reason: "initial-discovery" | "retirement") => void) => {
    fixture.sessionListeners.add(listener);
    return () => fixture.sessionListeners.delete(listener);
  },
}));
vi.mock("@/hosts/add-host/internal/pair-link-modal", () => ({ PairLinkModal: () => null }));
vi.mock("@/desktop/daemon/desktop-daemon", { spy: true });
vi.mocked(shouldUseDesktopDaemon).mockImplementation(() => fixture.syncSource !== null);
vi.mocked(getDesktopDaemonStatus).mockImplementation(
  async () => ({ serverId: fixture.syncSource }) as never,
);
vi.mock("@/runtime/host-features", { spy: true });
vi.mocked(selectHostFeature).mockImplementation(() => fixture.syncSource !== null);
vi.mock("./project-sync", { spy: true });
vi.mocked(setCloudProjectSyncForSource).mockImplementation(fixture.sync as never);
vi.mock("./transfer-chooser", () => ({ CloudTransferChooser: () => null }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountBridge: () => null,
  // As the real one: the proof dies when the account signs out or changes.
  captureAccountSessionScope: () => {
    const generation = fixture.generation;
    let retired = false;
    const listener = (reason: "initial-discovery" | "retirement") => {
      if (reason === "retirement") retired = true;
    };
    fixture.sessionListeners.add(listener);
    return {
      isCurrent: () => !retired && generation === fixture.generation,
      release: () => void fixture.sessionListeners.delete(listener),
    };
  },
  getAccountAccessToken: async () => null,
  getAccountSessionGeneration: () => fixture.generation,
  subscribeAccountSession: (listener: (reason: "initial-discovery" | "retirement") => void) => {
    fixture.sessionListeners.add(listener);
    return () => fixture.sessionListeners.delete(listener);
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.openUrl }));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const palette = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...palette,
      fontSize: Object.fromEntries(
        Object.entries(palette.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof palette.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: fixture.compact ? "xs" : "md" } }),
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: ReturnType<typeof current>) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  expect(fixture.sessionListeners.size).toBe(0);
  container?.remove();
  root = undefined;
  container = undefined;
  vi.unstubAllGlobals();
});

/** Opens every computer card's More section; idempotent, because only a closed one reads "More". */
async function openMore() {
  await act(async () => {
    for (const button of container!.querySelectorAll<HTMLElement>('[data-testid^="cloud-more-"]')) {
      if (button.textContent?.trim() === "More") button.click();
    }
  });
}

async function accountNotification(reason: "initial-discovery" | "retirement", advance = false) {
  await act(async () => {
    if (advance) fixture.generation++;
    for (const listener of Array.from(fixture.sessionListeners)) listener(reason);
  });
}

async function mount(
  options: {
    width?: number;
    theme?: string;
    computers?: typeof listFixture.computers;
    catalog?: typeof catalogFixture;
    client?: null;
    error?: boolean;
    denyStop?: boolean;
    retainedGiB?: number;
    refuseDelete?: boolean;
    github?: Array<{ installationId: number; login: string; connectedAt: string }>;
    renderSetup?: (control: React.ReactNode) => React.ReactNode;
  } = {},
) {
  let github = options.github ?? [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.theme = options.theme ?? "dark";
  fixture.compact = (options.width ?? 1200) < 500;
  fixture.scale = fixture.compact ? 1.2 : 1;
  fixture.generation = 0;
  fixture.syncSource = null;
  fixture.sync.mockClear();
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.openUrl.mockReset().mockResolvedValue(undefined);
  fixture.pair.mockReset().mockResolvedValue(undefined);
  await page.viewport(options.width ?? 1200, 900);
  const request = vi.fn(async (input: CloudWorkspaceBridgeRequest): Promise<unknown> => {
    if (options.error) throw new Error("offline");
    if (input.action === "github") return { installations: github };
    if (input.action === "github-install")
      return {
        url: "https://github.com/apps/amble-cloud/installations/new?state=gh1.state.sig",
        expiresAt: "2099-01-01T00:00:00Z",
      };
    if (input.action === "github-remove") {
      github = github.filter((item) => item.installationId !== input.input.installationId);
      return { removed: true };
    }
    if (input.action === "catalog") return options.catalog ?? catalogFixture;
    if (input.action === "list")
      return {
        ...listFixture,
        computers: options.computers ?? listFixture.computers,
        usage:
          options.retainedGiB === undefined
            ? listFixture.usage
            : { ...listFixture.usage, storageBytes: options.retainedGiB * 1024 ** 3 },
      };
    if (input.action === "budget") return listFixture.usage;
    if (input.action === "connection")
      return { offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" };
    if (input.action === "stop" && options.denyStop)
      return { error: { code: "CLOUD_WORKSPACE_DENIED", message: "Denied", retryable: false } };
    if (input.action === "delete" && options.refuseDelete)
      return { error: { code: "CLOUD_WORKSPACE_CONFLICT", message: "Changed", retryable: false } };
    return {
      computer: { ...computerFixture, status: input.action === "stop" ? "stopped" : "running" },
      operationId: "operation-one",
    };
  });
  const client = options.client === null ? null : createCloudWorkspacesBridgeClient({ request });
  container = document.createElement("div");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
  Object.assign(container.style, {
    maxWidth: "720px",
    margin: "0 auto",
    padding: "16px",
    boxSizing: "border-box",
    background: theme.colors.surface0,
  });
  document.body.style.margin = "0";
  document.body.style.backgroundColor = theme.colors.surface0;
  document.body.append(container);
  root = createRegistriesRoot(container);
  async function render(visible = true) {
    await act(async () =>
      root!.render(
        <PanelVisibilityProvider visible={visible}>
          <CloudComputersSettings client={client} renderSetup={options.renderSetup} />
        </PanelVisibilityProvider>,
      ),
    );
  }
  await render();
  if (client && !options.error)
    await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
  return { request, render };
}

test.each(["dark", "light"])(
  "cloud computer actions and spending controls fit desktop and compact %s themes",
  async (theme) => {
    const { request } = await mount({ theme });
    await openMore();
    await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
    await expect
      .element(page.getByText("No successful checkpoint reported", { exact: true }))
      .toBeVisible();
    for (const width of [1200, 390]) {
      fixture.compact = width < 500;
      await page.viewport(width, 900);
      await act(async () =>
        root!.render(
          <CloudComputersSettings client={createCloudWorkspacesBridgeClient({ request })} />,
        ),
      );
      await page.screenshot({
        path: `../../../../../../../output/cloud-workspaces-20261022/run-switch-${theme}-${width}.png`,
      });
      await act(async () =>
        page.getByRole("button", { name: "Usage and spending", exact: true }).click(),
      );
      await expect
        .element(page.getByRole("button", { name: "Review spending limit", exact: true }))
        .toBeVisible();
      const panel = page.getByTestId("cloud-computers-settings").element();
      const bounds = panel.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      for (const button of panel.querySelectorAll("button")) {
        if (!button.getClientRects().length) continue;
        const rect = button.getBoundingClientRect();
        expect(rect.right).toBeLessThanOrEqual(width);
      }
      await page.screenshot({
        path: `../../../../../../../output/cloud-workspaces-20261022/panel-${theme}-${width}.png`,
      });
    }
  },
);

test("distinguishes an imported checkpoint from a transfer receipt", async () => {
  const revision = "a".repeat(64);
  const syncedAt = "2026-10-22T00:00:00Z";
  await mount({
    computers: [
      {
        ...computerFixture,
        lastCheckpoint: { revision, syncedAt },
        lastImportedCheckpoint: { revision, importedAt: syncedAt },
      },
      {
        ...computerFixture,
        id: "cloud-two",
        name: "Second cloud computer",
        lastCheckpoint: { revision, syncedAt },
        lastImportedCheckpoint: { revision: "b".repeat(64), importedAt: syncedAt },
      },
    ],
  });
  await openMore();
  await expect.element(page.getByText("Files ready in cloud", { exact: true })).toBeVisible();
  await expect
    .element(
      page.getByText("Files sent; waiting for the cloud computer to import them", { exact: true }),
    )
    .toBeVisible();
});

test("signed-out/unconfigured service remains truthful and creates no network or pairing operation", async () => {
  const { request } = await mount({ client: null, width: 390 });
  await expect
    .element(page.getByText("Cloud Computers unavailable", { exact: true }))
    .toBeVisible();
  expect(request).not.toHaveBeenCalled();
  expect(fixture.pair).not.toHaveBeenCalled();
});

test("offline is distinct from an empty inventory", async () => {
  await mount({ error: true });
  await expect.element(page.getByText("Cloud status unavailable", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("No cloud computers yet", { exact: true }))
    .not.toBeInTheDocument();
});

test("opens the custom form ready to create once availability has loaded", async () => {
  await mount({ width: 1200 });
  await expect
    .element(page.getByRole("button", { name: "Add cloud computer", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Add cloud computer", exact: true }).click();
  await expect.element(page.getByText("New cloud computer", { exact: true })).toBeVisible();
  expect(document.body.textContent).not.toContain("Refresh cloud availability before creating");
  const review = [...document.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("Review and create"),
  );
  expect(review?.hasAttribute("disabled")).toBe(false);
});

test("adds a custom cloud computer through the reviewed form", async () => {
  const { request } = await mount({ width: 390 });
  await openMore();
  await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add cloud computer", exact: true }).click();
  await expect.element(page.getByTestId("cloud-create-name")).toBeVisible();
  expect(document.querySelector('[data-testid="cloud-create-variables"]')).not.toBeNull();
  expect(document.querySelector('[data-testid="cloud-create-secrets"]')).not.toBeNull();
  expect(request.mock.calls.some(([input]) => input.action === "create")).toBe(false);
});

test("budget drafts survive refresh and hidden settings", async () => {
  const { request, render } = await mount({ width: 390 });
  await act(async () =>
    page.getByRole("button", { name: "Usage and spending", exact: true }).click(),
  );
  await act(async () => page.getByTestId("cloud-budget").fill("12."));
  const budgetInput = page.getByTestId("cloud-budget").element();
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  expect(page.getByTestId("cloud-budget").element()).toBe(budgetInput);
  expect((budgetInput as HTMLInputElement).value).toBe("12.");
  await expect
    .element(page.getByRole("button", { name: "Review spending limit", exact: true }))
    .toBeDisabled();
  await render(false);
  const count = request.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(request).toHaveBeenCalledTimes(count);
  await render(true);
  expect((page.getByTestId("cloud-budget").element() as HTMLInputElement).value).toBe("12.");
});

test("active task stop review is serialized and never stops after cancellation", async () => {
  const { request } = await mount({ computers: [{ ...computerFixture, activeTasks: 2 }] });
  const approval = deferred<boolean>();
  fixture.confirm.mockReturnValueOnce(approval.promise);
  const stop = page
    .getByRole("button", { name: "Stop", exact: true })
    .element() as HTMLButtonElement;
  await act(async () => {
    stop.click();
    stop.click();
  });
  expect(fixture.confirm).toHaveBeenCalledOnce();
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.stringContaining("2 active tasks currently reported"),
      destructive: true,
    }),
  );
  expect(request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
  await act(async () => approval.resolve(false));
  expect(request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
  await act(async () => page.getByRole("button", { name: "Stop", exact: true }).click());
  expect(request.mock.calls.find(([input]) => input.action === "stop")?.[0]).toMatchObject({
    input: { expectedRevision: 1, confirmStopActiveTasks: true, confirmStopUnknownWorkload: false },
  });
});

test.each(["running", "unknown", "failed"] as const)(
  "unknown task status requires a separate force-stop review for %s computers",
  async (status) => {
    const { request } = await mount({
      width: 390,
      computers: [{ ...computerFixture, status, activeTasks: null, connectionReady: false }],
    });
    await openMore();
    await expect
      .element(page.getByText("Active task status unavailable", { exact: true }))
      .toBeVisible();
    const stop = page.getByRole("button", { name: "Stop", exact: true });
    await expect.element(stop).toBeEnabled();
    fixture.confirm.mockResolvedValueOnce(false);
    await act(async () => stop.click());
    expect(fixture.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: `Stop ${computerFixture.name} without task status?`,
        confirmLabel: "Force stop computer",
        destructive: true,
        message: expect.stringContaining("lose unflushed work"),
      }),
    );
    expect(fixture.confirm.mock.calls[0][0].message).toContain("last saved state");
    expect(fixture.confirm.mock.calls[0][0].message).not.toContain("charges");
    expect(request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
    await act(async () => stop.click());
    expect(request.mock.calls.find(([input]) => input.action === "stop")?.[0]).toMatchObject({
      input: {
        expectedRevision: 1,
        confirmStopActiveTasks: true,
        confirmStopUnknownWorkload: true,
      },
    });
  },
);

test("a denied force-stop remains an error after explicit approval", async () => {
  const { request } = await mount({
    denyStop: true,
    computers: [
      { ...computerFixture, status: "failed", activeTasks: null, connectionReady: false },
    ],
  });
  await act(async () => page.getByRole("button", { name: "Stop", exact: true }).click());
  await expect
    .element(
      page.getByText("This account cannot manage these cloud computers (CLOUD_ACCESS_DENIED)", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(request.mock.calls.filter(([input]) => input.action === "stop")).toHaveLength(1);
});

test("an idle stop never opts into unknown-workload recovery", async () => {
  const { request } = await mount();
  await act(async () => page.getByRole("button", { name: "Stop", exact: true }).click());
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ confirmLabel: "Stop computer", destructive: false }),
  );
  expect(request.mock.calls.find(([input]) => input.action === "stop")?.[0]).toMatchObject({
    input: { confirmStopActiveTasks: false, confirmStopUnknownWorkload: false },
  });
});

test("pairing is created only by Connect and uses the existing host admission owner", async () => {
  const { request } = await mount();
  expect(fixture.pair).not.toHaveBeenCalled();
  expect(request.mock.calls.some(([input]) => input.action === "connection")).toBe(false);
  await openMore();
  await act(async () => page.getByRole("button", { name: "Connect", exact: true }).click());
  expect(fixture.pair).toHaveBeenCalledExactlyOnceWith(offerFixture);
});

test("a stopped computer shows Starting and connects automatically once it is ready", async () => {
  const stopped = { ...computerFixture, status: "stopped" as const, connectionReady: false };
  const { request } = await mount({ computers: [stopped] });
  let status: "stopped" | "starting" | "running" = "stopped";
  request.mockImplementation(async (input) => {
    if (input.action === "catalog") return catalogFixture;
    if (input.action === "list")
      return {
        ...listFixture,
        computers: [{ ...stopped, status, connectionReady: status === "running", activeTasks: 0 }],
      };
    if (input.action === "connection")
      return { offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" };
    if (input.action === "budget") return listFixture.usage;
    if (input.action === "start") {
      status = "starting";
      return { computer: { ...stopped, status: "starting" }, operationId: "operation-one" };
    }
    return { computer: { ...stopped, status: "running" }, operationId: "operation-one" };
  });
  await act(async () => page.getByTestId(`cloud-start-and-connect-${stopped.id}`).click());
  await expect
    .element(page.getByText("Starting your cloud computer...", { exact: true }))
    .toBeVisible();
  expect(request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(1);
  expect(fixture.pair).not.toHaveBeenCalled();
  status = "running";
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  await vi.waitFor(() => expect(fixture.pair).toHaveBeenCalledExactlyOnceWith(offerFixture));
  await expect
    .element(page.getByText("Starting your cloud computer...", { exact: true }))
    .not.toBeInTheDocument();
  expect(request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(1);
});

test("a stopped computer offers other sizes with their price and resizes only after review", async () => {
  const catalog = {
    ...catalogFixture,
    sizes: [
      ...catalogFixture.sizes,
      { id: "large", label: "Large", cpus: 4, memoryMiB: 8192, computeHourlyCents: 9 },
    ],
  };
  const { request } = await mount({
    catalog,
    computers: [{ ...computerFixture, status: "stopped" }],
  });
  fixture.confirm.mockResolvedValueOnce(false);
  await openMore();
  await act(async () => page.getByRole("button", { name: "Resize to Large", exact: true }).click());
  expect(fixture.confirm).toHaveBeenLastCalledWith(
    expect.objectContaining({
      title: expect.stringContaining("Large"),
      message: expect.stringMatching(/\$0\.09\/hour/),
    }),
  );
  expect(request.mock.calls.some(([input]) => input.action === "resize")).toBe(false);
  await act(async () => page.getByRole("button", { name: "Resize to Large", exact: true }).click());
  expect(request.mock.calls.find(([input]) => input.action === "resize")?.[0]).toMatchObject({
    input: { sizeId: "large" },
  });
});

test("a running computer offers no resize", async () => {
  const catalog = {
    ...catalogFixture,
    sizes: [
      ...catalogFixture.sizes,
      { id: "large", label: "Large", cpus: 4, memoryMiB: 8192, computeHourlyCents: 9 },
    ],
  };
  await mount({ catalog, computers: [{ ...computerFixture, status: "running" }] });
  await expect
    .element(page.getByRole("button", { name: "Resize to Large", exact: true }))
    .not.toBeInTheDocument();
});

const githubAcme = { installationId: 42, login: "acme", connectedAt: "2026-11-16T05:00:00Z" };

test("GitHub: lists connected accounts and opens GitHub's install page to connect another", async () => {
  const { request } = await mount({ github: [githubAcme] });
  await expect.element(page.getByText("acme", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Connect another account", { exact: true })).toBeVisible();
  await act(async () => page.getByRole("button", { name: "Connect GitHub", exact: true }).click());
  expect(request.mock.calls.some(([input]) => input.action === "github-install")).toBe(true);
  expect(fixture.openUrl).toHaveBeenCalledWith(
    "https://github.com/apps/amble-cloud/installations/new?state=gh1.state.sig",
  );
  await expect
    .element(page.getByRole("button", { name: "Waiting for GitHub...", exact: true }))
    .toBeVisible();
});

test("GitHub: the first connection is offered when none exists", async () => {
  await mount({ github: [] });
  await expect.element(page.getByTestId("cloud-github-connect-row")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Connect GitHub", exact: true }))
    .toBeVisible();
});

test("GitHub: disconnecting asks first, and only a confirmed disconnect removes it", async () => {
  const { request } = await mount({ github: [githubAcme] });
  fixture.confirm.mockResolvedValueOnce(false);
  await act(async () => page.getByRole("button", { name: "Disconnect", exact: true }).click());
  expect(fixture.confirm).toHaveBeenLastCalledWith(
    expect.objectContaining({ title: "Disconnect acme?", destructive: true }),
  );
  expect(request.mock.calls.some(([input]) => input.action === "github-remove")).toBe(false);
  await act(async () => page.getByRole("button", { name: "Disconnect", exact: true }).click());
  await vi.waitFor(() =>
    expect(
      request.mock.calls.find(([input]) => input.action === "github-remove")?.[0],
    ).toMatchObject({
      input: { installationId: 42 },
    }),
  );
  await expect.element(page.getByTestId("cloud-github-acme")).not.toBeInTheDocument();
});

test("GitHub: the section fits a phone-width screen with a long account name", async () => {
  await mount({
    width: 390,
    github: [{ ...githubAcme, login: "a-very-long-organization-name-for-layout-checks" }],
  });
  await expect
    .element(page.getByText("a-very-long-organization-name-for-layout-checks", { exact: true }))
    .toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

test("storage destruction requires its own explicit reviewed intent", async () => {
  const { request } = await mount({ computers: [{ ...computerFixture, status: "stopped" }] });
  fixture.confirm.mockResolvedValueOnce(false);
  await openMore();
  await act(async () =>
    page.getByRole("button", { name: "Delete computer and storage", exact: true }).click(),
  );
  expect(request.mock.calls.some(([input]) => input.action === "delete")).toBe(false);
  await act(async () =>
    page.getByRole("button", { name: "Delete computer and storage", exact: true }).click(),
  );
  expect(request.mock.calls.find(([input]) => input.action === "delete")?.[0]).toMatchObject({
    input: { deleteStorage: true, confirmDelete: true },
  });
});

test("a computer stuck in unknown can be deleted once, and repeat taps are ignored", async () => {
  const { request } = await mount({ computers: [{ ...computerFixture, status: "unknown" }] });
  await openMore();
  const remove = () => page.getByRole("button", { name: "Delete computer", exact: true });
  await expect.element(remove()).toBeVisible();
  await act(async () => remove().click());
  const deletes = () => request.mock.calls.filter(([input]) => input.action === "delete");
  expect(deletes()).toHaveLength(1);
  expect(fixture.confirm.mock.calls.at(-1)?.[0]?.message).toContain("cannot confirm");
  const confirmsAfterFirst = fixture.confirm.mock.calls.length;
  const button = [...container!.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === "Delete computer",
  );
  expect(button?.hasAttribute("disabled")).toBe(true);
  await act(async () => {
    button?.click();
    button?.click();
  });
  expect(deletes()).toHaveLength(1);
  expect(fixture.confirm.mock.calls.length).toBe(confirmsAfterFirst);
});

test("the card leads with one primary action and keeps everything else under More", async () => {
  await mount({ computers: [{ ...computerFixture, status: "running" }] });
  const card = () => page.getByTestId(`cloud-computer-${computerFixture.id}`).element();
  await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  const names = () =>
    [...card().querySelectorAll("button")].map((button) => button.textContent?.trim());
  expect(names()).toEqual(["Stop", "More"]);
  expect(card().textContent).not.toMatch(/\$/);
  await openMore();
  expect(names()).toEqual(
    expect.arrayContaining(["Stop", "Less", "Connect", "Save as environment", "Transfer work"]),
  );
  expect(names()).not.toContain("Delete computer");
});

test("a stopped computer leads with Start and offers delete only under More", async () => {
  await mount({ computers: [{ ...computerFixture, status: "stopped" }] });
  const card = () => page.getByTestId(`cloud-computer-${computerFixture.id}`).element();
  const names = () =>
    [...card().querySelectorAll("button")].map((button) => button.textContent?.trim());
  await expect
    .element(page.getByTestId(`cloud-start-and-connect-${computerFixture.id}`))
    .toBeVisible();
  expect(names()).toEqual(["Start", "More"]);
  await openMore();
  expect(names()).toEqual(
    expect.arrayContaining(["Delete computer", "Delete computer and storage", "Transfer work"]),
  );
});

test("an unknown computer is checked in the background, not by a button wall", async () => {
  const unknown = { ...computerFixture, status: "unknown" as const, activeTasks: null };
  const { request } = await mount({ computers: [unknown] });
  let settled = false;
  request.mockImplementation(async (input) => {
    if (input.action === "catalog") return catalogFixture;
    if (input.action === "list")
      return {
        ...listFixture,
        computers: [settled ? { ...unknown, status: "stopped" as const } : unknown],
      };
    if (input.action === "environments") return { environments: [] };
    if (input.action === "github") return { installations: [] };
    if (input.action === "reconcile") {
      settled = true;
      return { computer: { ...unknown, status: "stopped" }, operationId: "operation-one" };
    }
    return { computer: unknown, operationId: "operation-one" };
  });
  const card = () => page.getByTestId(`cloud-computer-${computerFixture.id}`).element();
  expect(
    [...card().querySelectorAll("button")].map((button) => button.textContent?.trim()),
  ).toEqual(["Stop", "More"]);
  await vi.waitFor(
    () => expect(request.mock.calls.some(([input]) => input.action === "reconcile")).toBe(true),
    { timeout: 5000 },
  );
  await vi.waitFor(
    () =>
      expect(
        page.getByTestId(`cloud-start-and-connect-${computerFixture.id}`).element(),
      ).toBeTruthy(),
    { timeout: 5000 },
  );
});

test("the primary switch creates and starts the default cloud computer", async () => {
  const { request } = await mount({ computers: [] });
  let created = false;
  let status: "creating" | "stopped" | "starting" | "running" = "creating";
  request.mockImplementation(async (input) => {
    if (input.action === "catalog") return catalogFixture;
    if (input.action === "list") {
      return {
        ...listFixture,
        computers: created
          ? [{ ...computerFixture, status, connectionReady: status === "running" }]
          : [],
      };
    }
    if (input.action === "create") {
      created = true;
      return {
        computer: { ...computerFixture, status: "creating", connectionReady: false },
        operationId: "operation-one",
      };
    }
    if (input.action === "budget") return listFixture.usage;
    if (input.action === "start") {
      status = "starting";
      return {
        computer: { ...computerFixture, status: "starting", connectionReady: false },
        operationId: "operation-one",
      };
    }
    return {
      computer: { ...computerFixture, status },
      operationId: "operation-one",
    };
  });
  await act(async () => page.getByTestId("cloud-run-switch").click());
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Run Amble in the Cloud?",
    }),
  );
  const message: string = fixture.confirm.mock.calls[0][0].message;
  expect(message).not.toMatch(/\$|limit|per month/i);
  expect(message).toContain("sign in to the same account on your phone");
  expect(message).toContain("when this computer is off");
  for (const forbidden of [/per running hour/i, /GiB/, /Fly/i, /region/i, /size/i, /storage/i]) {
    expect(message).not.toMatch(forbidden);
  }
  await vi.waitFor(() =>
    expect(request.mock.calls.filter(([input]) => input.action === "create")).toHaveLength(1),
  );
  expect(request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(0);
  status = "stopped";
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  await vi.waitFor(() =>
    expect(request.mock.calls.filter(([input]) => input.action === "start")).toHaveLength(1),
  );
  status = "running";
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  await expect
    .element(page.getByTestId("cloud-run-switch"))
    .toHaveAttribute("aria-checked", "true");
});

const setupSteps = (control: React.ReactNode) => <div data-testid="setup-steps">{control}</div>;

test("the setup steps hold while a background refresh runs, and stay out of the way of a computer", async () => {
  const { request, render } = await mount({ computers: [], renderSetup: setupSteps });
  await expect.element(page.getByTestId("setup-steps")).toBeVisible();
  expect(container!.textContent).not.toContain("Private repositories");
  const steps = document.querySelector('[data-testid="setup-steps"]');
  const slow = deferred<typeof listFixture>();
  const answer = request.getMockImplementation()!;
  request.mockImplementation(async (input) =>
    input.action === "list" ? slow.promise : answer(input),
  );
  const reads = () => request.mock.calls.filter(([input]) => input.action === "list").length;
  const before = reads();
  // Showing the panel again reads the account's computers again.
  await render(false);
  await render(true);
  await vi.waitFor(() => expect(reads()).toBeGreaterThan(before));
  expect(document.querySelector('[data-testid="setup-steps"]')).toBe(steps);
  await act(async () => slow.resolve(listFixture));
  await expect.element(page.getByText(computerFixture.name, { exact: true })).toBeVisible();
  expect(document.querySelector('[data-testid="setup-steps"]')).toBeNull();
});

test("project sync still starts when the first computer replaces the setup steps", async () => {
  const { request } = await mount({ computers: [], renderSetup: setupSteps });
  fixture.syncSource = "this-computer";
  let status: "none" | "creating" | "running" = "none";
  const answer = request.getMockImplementation()!;
  request.mockImplementation(async (input) => {
    const computer = {
      ...computerFixture,
      status: status === "running" ? ("running" as const) : ("creating" as const),
      connectionReady: status === "running",
    };
    if (input.action === "list")
      return { ...listFixture, computers: status === "none" ? [] : [computer] };
    if (input.action === "create") {
      status = "creating";
      return { computer, operationId: "operation-one" };
    }
    return answer(input);
  });
  await act(async () => page.getByTestId("cloud-run-switch").click());
  await expect
    .element(page.getByRole("button", { name: "Refresh cloud computers", exact: true }))
    .toBeVisible();
  expect(document.querySelector('[data-testid="setup-steps"]')).toBeNull();
  expect(fixture.sync).not.toHaveBeenCalled();
  status = "running";
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  await vi.waitFor(() =>
    expect(fixture.sync).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true, cloudComputerId: computerFixture.id }),
    ),
  );
});

test("the switch starts an existing stopped computer without creating another", async () => {
  const { request } = await mount({
    computers: [{ ...computerFixture, status: "stopped", connectionReady: false }],
  });
  await act(async () => page.getByTestId("cloud-run-switch").click());
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ title: `Start ${computerFixture.name}?` }),
  );
  expect(request.mock.calls.some(([input]) => input.action === "create")).toBe(false);
  expect(request.mock.calls.find(([input]) => input.action === "budget")?.[0]).toMatchObject({
    action: "budget",
    input: { fallbackEnabled: true },
  });
  await vi.waitFor(() =>
    expect(request.mock.calls.find(([input]) => input.action === "start")?.[0]).toMatchObject({
      action: "start",
      id: computerFixture.id,
      input: { expectedRevision: 1 },
    }),
  );
});

test("the switch stops a running computer through the existing review", async () => {
  const { request } = await mount();
  await act(async () => page.getByTestId("cloud-run-switch").click());
  expect(fixture.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ title: `Stop ${computerFixture.name}?` }),
  );
  expect(request.mock.calls.find(([input]) => input.action === "budget")?.[0]).toMatchObject({
    action: "budget",
    input: { fallbackEnabled: false },
  });
  await vi.waitFor(() =>
    expect(request.mock.calls.find(([input]) => input.action === "stop")?.[0]).toMatchObject({
      action: "stop",
      id: computerFixture.id,
    }),
  );
});

test("a failed computer is not toggled without its recovery action", async () => {
  await mount({
    computers: [
      { ...computerFixture, status: "failed", activeTasks: null, connectionReady: false },
    ],
  });
  await expect.element(page.getByTestId("cloud-run-switch")).toBeDisabled();
});

test("the switch explains local-first phone access and automatic cloud fallback", async () => {
  await mount();
  await expect
    .element(
      page.getByText(
        /Available to your phone when this computer is off\. Amble keeps using this computer while it is on\./,
      ),
    )
    .toBeVisible();
  await expect.element(page.getByText(/sign in to the same account on your phone/i)).toBeVisible();
});

test.each([false, true])(
  "initial account discovery preserves hidden Cloud drafts and resumes reads (generation advance: %s)",
  async (advance) => {
    const { request, render } = await mount();
    await act(async () =>
      page.getByRole("button", { name: "Usage and spending", exact: true }).click(),
    );
    await act(async () => page.getByTestId("cloud-budget").fill("31.25"));
    await render(false);
    request.mockClear();
    await accountNotification("initial-discovery", advance);
    expect(request).not.toHaveBeenCalled();
    await render(true);
    await openMore();
    await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
    expect((page.getByTestId("cloud-budget").element() as HTMLInputElement).value).toBe("31.25");
    expect(request.mock.calls.map(([input]) => input.action)).toContain("list");
    expect(
      request.mock.calls.some(
        ([input]) => !["catalog", "list", "environments", "github"].includes(input.action),
      ),
    ).toBe(false);
  },
);

test("a same-generation restored sign-in recovers from unavailable account reads", async () => {
  const { request } = await mount({ error: true });
  request.mockImplementation(async (input) =>
    input.action === "catalog" ? catalogFixture : listFixture,
  );
  await accountNotification("initial-discovery");
  await openMore();
  await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
});

test("sign-in attempt and same-generation commit clear old budget drafts and keep Cloud actions usable", async () => {
  await mount();
  await act(async () =>
    page.getByRole("button", { name: "Usage and spending", exact: true }).click(),
  );
  await act(async () => page.getByTestId("cloud-budget").fill("99"));
  await accountNotification("retirement", true);
  await act(async () =>
    page.getByRole("button", { name: "Usage and spending", exact: true }).click(),
  );
  expect((page.getByTestId("cloud-budget").element() as HTMLInputElement).value).not.toBe("99");
  const generation = fixture.generation;
  await accountNotification("retirement");
  expect(fixture.generation).toBe(generation);
  await openMore();
  await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
});

test("account retirement suppresses a late connection offer before pairing and fresh Connect still works", async () => {
  const { request } = await mount();
  const pending = deferred<unknown>();
  request.mockReturnValueOnce(pending.promise);
  await openMore();
  await act(async () => page.getByRole("button", { name: "Connect", exact: true }).click());
  await accountNotification("retirement");
  await openMore();
  await expect.element(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await act(async () =>
    pending.resolve({ offer: offerFixture, expiresAt: "2099-01-01T00:00:00Z" }),
  );
  expect(fixture.pair).not.toHaveBeenCalled();
  await openMore();
  await act(async () => page.getByRole("button", { name: "Connect", exact: true }).click());
  expect(fixture.pair).toHaveBeenCalledExactlyOnceWith(offerFixture);
});

test("a late previous-account inventory cannot overwrite refreshed current-account rows", async () => {
  const { request } = await mount();
  const pending = deferred<unknown>();
  request
    .mockImplementationOnce(async () => catalogFixture)
    .mockImplementationOnce(() => pending.promise);
  await act(async () =>
    page.getByRole("button", { name: "Refresh cloud computers", exact: true }).click(),
  );
  request.mockImplementation(async (input) =>
    input.action === "catalog"
      ? catalogFixture
      : {
          ...listFixture,
          computers: [{ ...computerFixture, name: "Current account computer" }],
        },
  );
  await accountNotification("retirement", true);
  await expect.element(page.getByText("Current account computer", { exact: true })).toBeVisible();
  await act(async () =>
    pending.resolve({
      ...listFixture,
      computers: [{ ...computerFixture, name: "Old account computer" }],
    }),
  );
  expect(container!.textContent).not.toContain("Old account computer");
  await expect.element(page.getByText("Current account computer", { exact: true })).toBeVisible();
});

test("approval of an old account's stop review cannot dispatch after same-generation retirement", async () => {
  const { request } = await mount();
  const approval = deferred<boolean>();
  fixture.confirm.mockReturnValueOnce(approval.promise);
  await act(async () => page.getByRole("button", { name: "Stop", exact: true }).click());
  await accountNotification("retirement");
  await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
  await act(async () => approval.resolve(true));
  expect(request.mock.calls.some(([input]) => input.action === "stop")).toBe(false);
});

function deletedComputer(id: string, name: string, storageGiB = 10) {
  return { ...computerFixture, id, name, storageGiB, status: "deleted" as const };
}

test("lists a deleted computer only while it can still hold storage", async () => {
  const { request } = await mount({
    computers: [
      deletedComputer("cloud-kept", "Kept computer"),
      deletedComputer("cloud-gone", "Purged computer", 30),
    ],
    retainedGiB: 10,
  });
  await expect.element(page.getByText("Kept computer", { exact: true })).toBeVisible();
  expect(container!.textContent).not.toContain("Purged computer");
  await openMore();
  const purge = page.getByRole("button", { name: "Delete retained storage", exact: true });
  await expect.element(purge).toBeEnabled();
  await act(async () => purge.click());
  expect(request.mock.calls.find(([input]) => input.action === "delete")?.[0]).toMatchObject({
    id: "cloud-kept",
    input: { deleteStorage: true, confirmDelete: true },
  });
});

test("says storage was already deleted instead of showing a conflict code", async () => {
  await mount({
    computers: [
      deletedComputer("cloud-first", "First computer"),
      deletedComputer("cloud-second", "Second computer"),
    ],
    retainedGiB: 10,
    refuseDelete: true,
  });
  await openMore();
  await act(async () =>
    page.getByRole("button", { name: "Delete retained storage", exact: true }).first().click(),
  );
  await expect.element(page.getByTestId("cloud-storage-notice")).toBeVisible();
  expect(container!.textContent).toContain(
    "First computer had no storage left, so it is no longer listed.",
  );
  expect(container!.textContent).not.toContain("CLOUD_CONFLICT");
  expect(container!.textContent).not.toContain("Cloud status unavailable");
  expect(container!.querySelector('[data-testid="cloud-more-actions-cloud-first"]')).toBeNull();
});

test("explains a refused change in words, without calling the cloud unavailable", async () => {
  await mount({
    computers: [{ ...computerFixture, status: "stopped" as const }],
    refuseDelete: true,
  });
  await openMore();
  await act(async () => page.getByRole("button", { name: "Delete computer", exact: true }).click());
  await expect.element(page.getByText("Nothing was changed", { exact: true })).toBeVisible();
  expect(container!.textContent).not.toContain("CLOUD_CONFLICT");
  expect(container!.textContent).not.toContain("Cloud status unavailable");
});

// Design evidence for the 2026-12-03 redesign: the full panel at four widths in both themes. Vite's
// fs allow list keeps writes inside the app; the folder is copied to the evidence root after the run.
const REDESIGN_EVIDENCE = ".vitest-screenshots/bots-cloud-redesign-20261203";
for (const theme of ["dark", "light"]) {
  for (const width of [1200, 1024, 800, 390]) {
    test(`capture cloud panel ${theme} ${width}`, async () => {
      await mount({
        width,
        theme,
        github: [{ installationId: 7, login: "amble-labs", connectedAt: "2026-11-01T00:00:00Z" }],
      });
      await expect.element(page.getByTestId("cloud-run-switch")).toBeVisible();
      await page.screenshot({
        path: `${REDESIGN_EVIDENCE}/cloud-panel-${width}-${theme}.png`,
        fullPage: true,
      });
    });
  }
}
