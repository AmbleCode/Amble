import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { CloudCheckpointHostRequest } from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { CloudTransferChooser } from "./transfer-chooser";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { CloudCheckpointControls } from "./checkpoint-controls";
import { createCloudCheckpointClient } from "./checkpoint-client";
import { createCloudWorkspacesBridgeClient } from "./client";
import { computerFixture, deferred } from "./testing/fixtures";

const fixture = vi.hoisted(() => {
  const rpc = vi.fn();
  return {
    generation: 0,
    sessionListeners: new Set<(reason: "initial-discovery" | "retirement") => void>(),
    rpc,
    sourceClient: { cloudCheckpoint: rpc },
    confirm: vi.fn(),
    connected: true,
    host: { serverId: "source-host", label: "Source computer" },
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [fixture.host],
  useHostRuntimeClient: () => fixture.sourceClient,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeConnectionStatuses: () => new Map([["source-host", "online"]]),
  useHostRuntimeSnapshot: () => undefined,
  useHostMutations: () => ({}),
  getHostRuntimeStore: () => ({
    getSnapshot: () => undefined,
    getClient: () => undefined,
  }),
}));
vi.mock("@/runtime/host-features", async (original) => ({
  ...(await original<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
  useHostFeatureMap: (serverIds: readonly string[]) => new Map(serverIds.map((id) => [id, true])),
  useHostFeatureAvailabilityMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((id) => [id, true])),
}));
vi.mock("@/stores/session-store-hooks", async (original) => ({
  ...(await original<typeof import("@/stores/session-store-hooks")>()),
  useWorkspace: (_serverId: string, workspaceId: string) => ({
    id: workspaceId,
    name: workspaceId === "local-one" ? "Main workspace" : "Other workspace",
    projectId: "local-project",
  }),
  useWorkspaceDirectory: () => null,
  useWorkspaceDirectoryServerIds: (serverIds: readonly string[]) => [...serverIds],
  useWorkspaceStructure: () => ({
    projects: [
      {
        projectName: "Portal",
        hosts: [{ serverId: "source-host", projectId: "local-project" }],
        workspaceKeys: ["source-host:local-one", "source-host:local-two"],
      },
    ],
  }),
}));
vi.mock("@/types/host-connection", async (original) => ({
  ...(await original<typeof import("@/types/host-connection")>()),
  hostDisplayName: (host: { label: string }) => host.label,
}));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountBridge: () => null,
  getAccountAccessToken: async () => null,
  isAccountSessionCurrent: () => true,
  requestAccountStatus: async () => null,
  subscribeAccountStatusTicks: () => () => {},
  getAccountSessionGeneration: () => fixture.generation,
  subscribeAccountSession: (listener: (reason: "initial-discovery" | "retirement") => void) => {
    fixture.sessionListeners.add(listener);
    return () => fixture.sessionListeners.delete(listener);
  },
  captureAccountSessionScope: () => {
    const generation = fixture.generation;
    return {
      isCurrent: () => generation === fixture.generation,
      release: () => {},
    };
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("expo-router", () => {
  const router = {
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    navigate: vi.fn(),
    dismiss: vi.fn(),
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useSegments: () => [],
    usePathname: () => "/",
    useFocusEffect: () => {},
    useIsFocused: () => true,
    useNavigation: () => ({ addListener: () => () => {}, navigate: vi.fn(), goBack: vi.fn() }),
    Redirect: () => null,
  };
});
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
  SYNTAX_THEME_IDS: [],
  SYNTAX_THEME_OPTIONS: [],
  isSyntaxThemeId: () => false,
  resolveSyntaxColors: () => ({}),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme: theme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme, rt: { breakpoint: "md" } }),
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Styles | ((palette: typeof theme) => Styles)) =>
        typeof styles === "function" ? styles(theme) : styles,
    },
    withUnistyles:
      (Component: React.ElementType, mapping?: (palette: typeof theme) => object) =>
      ({ uniProps, ...props }: { uniProps?: (palette: typeof theme) => object }) =>
        React.createElement(Component, { ...props, ...mapping?.(theme), ...uniProps?.(theme) }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  expect(fixture.sessionListeners.size).toBe(0);
  container?.remove();
  vi.unstubAllGlobals();
});
const revision = "a".repeat(64);
const stableScope = {
  principalId: "cloud-account",
  projectId: "cloud-project",
  workspaceId: "cloud-workspace",
  cloudComputerId: "cloud-one",
};
const status = {
  continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
  lastSuccessfulSync: null,
};
const manifest = {
  version: 1,
  scope: stableScope,
  createdAt: "2026-10-22T00:00:00Z",
  parentRevision: null,
  git: { head: null, branch: null, dirty: true, statusHash: "b".repeat(64) },
  continuation: null,
  files: [{ path: "src/app.ts", sha256: revision, bytes: 10 }],
  totalBytes: 10,
};

function checkpointReply(input: CloudCheckpointHostRequest) {
  switch (input.action) {
    case "bind":
      return { scope: stableScope, status };
    case "prepare":
      return { reviewId: "review-one", revision, manifest, expiresAt: "2099-01-01T00:00:00Z" };
    case "commit":
      return { revision, manifest };
    case "upload":
      return { revision, syncedAt: "2026-10-22T00:00:00Z" };
    default:
      return status;
  }
}

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.generation = 0;
  fixture.connected = true;
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.rpc.mockReset().mockImplementation(async (input: CloudCheckpointHostRequest) => ({
    action: input.action,
    data: checkpointReply(input),
  }));
  const request = vi.fn(
    async (): Promise<unknown> => ({
      bindingToken: "private-test-binding-token".repeat(3),
      expiresAt: "2099-01-01T00:00:00Z",
    }),
  );
  const client = createCloudWorkspacesBridgeClient({ request });
  await page.viewport(1200, 1000);
  container = document.createElement("div");
  container.style.cssText = "max-width:720px;margin:auto;padding:16px;background:#171717";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () =>
    root!.render(<CloudTransferChooser computer={computerFixture} client={client} />),
  );
  return { request };
}

async function chooseSource(workspace: "local-one" | "local-two") {
  await act(async () => page.getByTestId("cloud-transfer-source-cloud-one").click());
  const option = page.getByText(`Workspace ${workspace}`, { exact: true });
  await expect.element(option).toBeVisible();
  let last = "";
  let settled = 0;
  await vi.waitFor(() => {
    const rect = option.element().getBoundingClientRect();
    const next = `${rect.left},${rect.top},${rect.width},${rect.height}`;
    settled = next === last ? settled + 1 : 0;
    last = next;
    expect(settled).toBeGreaterThanOrEqual(2);
  });
  await act(async () => option.click());
}

test("explicit binding uses the selected source host/workspace and never renders its private token", async () => {
  const { request } = await mount();
  expect(request).not.toHaveBeenCalled();
  expect(fixture.rpc).not.toHaveBeenCalled();
  await chooseSource("local-one");
  expect(request).not.toHaveBeenCalled();
  await act(async () =>
    page.getByRole("button", { name: "Authorize checkpoint transfer", exact: true }).click(),
  );
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "checkpoint-binding",
      id: "cloud-one",
      input: {
        sourceHostId: "source-host",
        localWorkspaceId: "local-one",
        localProjectId: "local-project",
      },
    }),
  );
  expect(fixture.rpc.mock.calls[0][0]).toMatchObject({
    action: "bind",
    workspaceId: "local-one",
    cloudComputerId: "cloud-one",
  });
  expect(container!.textContent).not.toContain("private-test-binding-token");
  await expect
    .element(page.getByRole("button", { name: "Review checkpoint", exact: true }))
    .toBeVisible();
});

test("a late binding for a replaced source workspace cannot bind or update the new selection", async () => {
  const { request } = await mount();
  await chooseSource("local-one");
  const pending = deferred<{ bindingToken: string; expiresAt: string }>();
  request.mockReturnValueOnce(pending.promise);
  await act(async () =>
    page.getByRole("button", { name: "Authorize checkpoint transfer", exact: true }).click(),
  );
  await chooseSource("local-two");
  await act(async () =>
    pending.resolve({
      bindingToken: "private-test-binding-token".repeat(3),
      expiresAt: "2099-01-01T00:00:00Z",
    }),
  );
  expect(fixture.rpc).not.toHaveBeenCalled();
  await expect
    .element(page.getByRole("button", { name: "Authorize checkpoint transfer", exact: true }))
    .toBeEnabled();
});

test("reviewed files are committed and uploaded only after explicit confirmation", async () => {
  await mount();
  await chooseSource("local-one");
  await act(async () =>
    page.getByRole("button", { name: "Authorize checkpoint transfer", exact: true }).click(),
  );
  await act(async () =>
    page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
  );
  await act(async () =>
    page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
  );
  await expect.element(page.getByText("src/app.ts · 10 bytes", { exact: true })).toBeVisible();
  expect(fixture.rpc.mock.calls.some(([input]) => input.action === "commit")).toBe(false);
  fixture.confirm.mockResolvedValueOnce(false);
  await act(async () =>
    page.getByRole("button", { name: "Create and send checkpoint", exact: true }).click(),
  );
  expect(fixture.rpc.mock.calls.some(([input]) => input.action === "commit")).toBe(false);
  await act(async () =>
    page.getByRole("button", { name: "Create and send checkpoint", exact: true }).click(),
  );
  expect(fixture.rpc.mock.calls.map(([input]) => input.action)).toContain("upload");
  expect(
    (
      page
        .getByRole("textbox", { name: "Departure checkpoint revision", exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe(revision);
});

test.each(["stopped", "disconnected", "superseded", "ready"] as const)(
  "handoff requires the running computer and latest source receipt: %s",
  async (condition) => {
    const { request } = await mount();
    await chooseSource("local-one");
    await act(async () =>
      page.getByRole("button", { name: "Authorize checkpoint transfer", exact: true }).click(),
    );
    const receipt = { revision, syncedAt: "2026-10-22T00:00:00Z" };
    fixture.rpc.mockImplementation(async (input: CloudCheckpointHostRequest) => ({
      action: input.action,
      data:
        input.action === "status"
          ? { ...status, lastSuccessfulSync: receipt }
          : checkpointReply(input),
    }));
    request.mockResolvedValue({
      ...computerFixture,
      status: condition === "stopped" ? "stopped" : "running",
      connectionReady: condition !== "disconnected",
      lastCheckpoint:
        condition === "superseded" ? { ...receipt, revision: "c".repeat(64) } : receipt,
      lastImportedCheckpoint: { revision, importedAt: receipt.syncedAt },
    });
    await act(async () =>
      page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
    );
    await act(async () =>
      page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
    );
    await act(async () =>
      page.getByRole("button", { name: "Create and send checkpoint", exact: true }).click(),
    );
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith({ action: "get", id: "cloud-one" }),
    );
    if (condition === "ready") {
      await expect.element(page.getByText("Files ready in cloud", { exact: true })).toBeVisible();
    } else {
      await expect
        .element(page.getByText("Transferring files to cloud", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("Files ready in cloud", { exact: true }))
        .not.toBeInTheDocument();
    }
  },
);

async function mountCheckpointControls() {
  await mount();
  const request = vi.fn(
    async (input: CloudCheckpointHostRequest): Promise<unknown> => checkpointReply(input),
  );
  const client = createCloudCheckpointClient({ scope: stableScope, request });
  await act(async () =>
    root!.render(
      <CloudCheckpointControls
        client={client}
        sourceLabel="Source computer"
        cloudLabel="Cloud computer"
      />,
    ),
  );
  await expect
    .element(page.getByRole("textbox", { name: "Files to checkpoint", exact: true }))
    .toBeVisible();
  return { request };
}

test("shows files ready only when the cloud computer reports the acknowledged revision", async () => {
  await mount();
  const syncedAt = "2026-10-22T00:00:00Z";
  const synced = { ...status, lastSuccessfulSync: { revision, syncedAt } };
  const request = vi.fn(
    async (input: CloudCheckpointHostRequest): Promise<unknown> =>
      input.action === "status" ? synced : checkpointReply(input),
  );
  const client = createCloudCheckpointClient({ scope: stableScope, request });
  const renderWithImport = async (importedRevision: string | null) =>
    act(async () =>
      root!.render(
        <CloudCheckpointControls
          client={client}
          sourceLabel="Source computer"
          cloudLabel="Cloud computer"
          importedRevision={importedRevision}
        />,
      ),
    );
  await renderWithImport(null);
  await expect
    .element(page.getByText("Transferring files to cloud", { exact: true }))
    .toBeVisible();
  expect(
    (
      page
        .getByRole("textbox", { name: "Departure checkpoint revision", exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe(revision);
  expect(container!.textContent).not.toContain("Files ready in cloud");
  await renderWithImport(revision);
  await expect.element(page.getByText("Files ready in cloud", { exact: true })).toBeVisible();
});

test("a reviewed handoff uploads before waiting and completes only after runtime acknowledgement", async () => {
  await mount();
  const imported = deferred<string | null>();
  const transferred = vi.fn();
  const request = vi.fn(
    async (input: CloudCheckpointHostRequest): Promise<unknown> => checkpointReply(input),
  );
  request.mockImplementation(async (input: CloudCheckpointHostRequest) =>
    input.action === "status"
      ? { ...status, lastSuccessfulSync: { revision, syncedAt: "2026-10-22T00:00:00Z" } }
      : checkpointReply(input),
  );
  const waitForImport = vi.fn(() => imported.promise);
  const client = createCloudCheckpointClient({ scope: stableScope, request });
  await act(async () =>
    root!.render(
      <CloudCheckpointControls
        client={client}
        sourceLabel="Source computer"
        cloudLabel="Cloud computer"
        waitForImport={waitForImport}
        onTransferred={transferred}
      />,
    ),
  );
  await act(async () =>
    page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
  );
  await act(async () =>
    page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
  );
  await act(async () =>
    page.getByRole("button", { name: "Create and send checkpoint", exact: true }).click(),
  );
  await vi.waitFor(() => expect(waitForImport).toHaveBeenCalledWith(revision));
  expect(
    request.mock.calls.map(([input]) => input.action).filter((action) => action !== "status"),
  ).toEqual(["prepare", "commit", "upload"]);
  expect(transferred).not.toHaveBeenCalled();
  await expect
    .element(page.getByText("Transferring files to cloud", { exact: true }))
    .toBeVisible();
  await act(async () => imported.resolve(revision));
  await vi.waitFor(() => expect(transferred).toHaveBeenCalledTimes(1));
});

test.each(["upload", "acknowledgement"] as const)(
  "hiding a transfer during %s retires polling and completion",
  async (stage) => {
    await mount();
    const upload = deferred<unknown>();
    const imported = deferred<string | null>();
    const transferred = vi.fn();
    const request = vi.fn(
      async (input: CloudCheckpointHostRequest): Promise<unknown> =>
        input.action === "upload" && stage === "upload"
          ? upload.promise
          : input.action === "status"
            ? { ...status, lastSuccessfulSync: { revision, syncedAt: "2026-10-22T00:00:00Z" } }
            : checkpointReply(input),
    );
    const waitForImport = vi.fn(() => imported.promise);
    const client = createCloudCheckpointClient({ scope: stableScope, request });
    const render = (visible: boolean) =>
      act(async () =>
        root!.render(
          <PanelVisibilityProvider visible={visible}>
            <CloudCheckpointControls
              client={client}
              sourceLabel="Source computer"
              cloudLabel="Cloud computer"
              waitForImport={waitForImport}
              onTransferred={transferred}
            />
          </PanelVisibilityProvider>,
        ),
      );
    await render(true);
    await act(async () =>
      page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
    );
    await act(async () =>
      page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
    );
    await act(async () =>
      page.getByRole("button", { name: "Create and send checkpoint", exact: true }).click(),
    );
    await vi.waitFor(() =>
      expect(request.mock.calls.some(([input]) => input.action === "upload")).toBe(true),
    );
    if (stage === "acknowledgement")
      await vi.waitFor(() => expect(waitForImport).toHaveBeenCalledOnce());
    await render(false);
    await act(async () => {
      upload.resolve({ revision, syncedAt: "2026-10-22T00:00:00Z" });
      imported.resolve(revision);
    });
    await expect
      .element(page.getByRole("button", { name: "Review checkpoint", exact: true }))
      .toBeEnabled();
    expect(waitForImport).toHaveBeenCalledTimes(stage === "upload" ? 0 : 1);
    expect(transferred).not.toHaveBeenCalled();
    await render(true);
    if (stage === "acknowledgement")
      await expect
        .element(page.getByText("Cloud import not confirmed", { exact: true }))
        .toBeVisible();
    expect(transferred).not.toHaveBeenCalled();
  },
);

async function checkpointAccountNotification(
  reason: "initial-discovery" | "retirement",
  advance = false,
) {
  await act(async () => {
    if (advance) fixture.generation++;
    for (const listener of Array.from(fixture.sessionListeners)) listener(reason);
  });
}

test.each([false, true])(
  "checkpoint initial discovery retains input/review without replaying writes (generation advance: %s)",
  async (advance) => {
    const { request } = await mountCheckpointControls();
    await act(async () =>
      page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
    );
    await act(async () =>
      page
        .getByRole("textbox", { name: "Departure checkpoint revision", exact: true })
        .fill(revision),
    );
    await act(async () =>
      page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
    );
    await expect
      .element(page.getByRole("button", { name: "Create and send checkpoint", exact: true }))
      .toBeVisible();
    await checkpointAccountNotification("initial-discovery", advance);
    await expect
      .element(page.getByRole("button", { name: "Review checkpoint", exact: true }))
      .toBeEnabled();
    expect(
      (
        page
          .getByRole("textbox", { name: "Files to checkpoint", exact: true })
          .element() as HTMLInputElement
      ).value,
    ).toBe("src/app.ts");
    expect(
      (
        page
          .getByRole("textbox", { name: "Departure checkpoint revision", exact: true })
          .element() as HTMLInputElement
      ).value,
    ).toBe(revision);
    await expect
      .element(page.getByRole("button", { name: "Create and send checkpoint", exact: true }))
      .toBeVisible();
    expect(
      request.mock.calls.some(([input]) =>
        ["commit", "upload", "return.apply", "continuous"].includes(input.action),
      ),
    ).toBe(false);
    await act(async () =>
      page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
    );
    await expect
      .element(page.getByRole("button", { name: "Create and send checkpoint", exact: true }))
      .toBeVisible();
  },
);

test("a same-generation account retirement clears checkpoint drafts and discards late preparation", async () => {
  const { request } = await mountCheckpointControls();
  await act(async () =>
    page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
  );
  const pending = deferred<unknown>();
  request.mockReturnValueOnce(pending.promise);
  await act(async () =>
    page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
  );
  await checkpointAccountNotification("retirement");
  await expect
    .element(page.getByRole("button", { name: "Review checkpoint", exact: true }))
    .toBeDisabled();
  expect(
    (
      page
        .getByRole("textbox", { name: "Files to checkpoint", exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe("");
  await act(async () =>
    pending.resolve({
      reviewId: "review-old-account",
      revision,
      manifest,
      expiresAt: "2099-01-01T00:00:00Z",
    }),
  );
  expect(container!.textContent).not.toContain("Create and send checkpoint");
  expect(request.mock.calls.some(([input]) => input.action === "commit")).toBe(false);
  await act(async () =>
    page.getByRole("textbox", { name: "Files to checkpoint", exact: true }).fill("src/app.ts"),
  );
  await act(async () =>
    page.getByRole("button", { name: "Review checkpoint", exact: true }).click(),
  );
  await expect
    .element(page.getByRole("button", { name: "Create and send checkpoint", exact: true }))
    .toBeVisible();
});
