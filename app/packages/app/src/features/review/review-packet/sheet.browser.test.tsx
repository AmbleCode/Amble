import React, {
  act,
  createElement,
  StrictMode,
  useCallback,
  useMemo,
  useState,
  type ElementType,
} from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { unzipSync } from "fflate";
import { ReviewPacketSheet, type ReviewPacketSheetProps } from "./sheet";
import type { ReviewClient, ReviewScope, ReviewScreenshot } from "./model";
import { i18n } from "@/i18n/i18next";
import type { AttachmentMetadata } from "@/attachments/types";
import { useTestEvidenceStore, type TestEvidence } from "@/features/verification/project-tests";
import { strFromU8 } from "fflate";
import { attachPreviewErrorEvidence } from "@/features/app-development/preview-error-evidence";
import { ConversationReviewEntry } from "./conversation-entry";
import { WorkspaceReviewProvider } from "./workspace-entry";
import { useSessionStore, type Agent } from "@/stores/session-store";
import {
  getHostRuntimeStore,
  HostRuntimeStore,
  useHostRuntimeConnectionStatus,
  type HostRuntimeConnectionStatus,
  type HostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { createVerificationRunJournal } from "@/features/verification/verification-runs";
import {
  verificationFixture,
  verificationMemoryStorage,
} from "@/features/verification/verification-runs/testing";

const fixture = vi.hoisted<{
  theme: string;
  width: number;
  fontScale: number;
  connection: HostRuntimeConnectionStatus;
}>(() => ({
  theme: "light",
  width: 1280,
  fontScale: 1,
  connection: "online",
}));
// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
// Match the route-recovery browser seam: retain actual exports without an
// async importOriginal factory waiting on runtime modules that import it again.
vi.mock("@/runtime/host-runtime", { spy: true });
const io = vi.hoisted(() => ({
  read: vi.fn(
    async (_input: { attachment: AttachmentMetadata }) =>
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
  ),
  save: vi.fn(async (_bytes: Uint8Array) => undefined),
  preview: vi.fn(
    async () =>
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
  ),
  release: vi.fn(async () => undefined),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("@/attachments/store", () => ({
  getAttachmentStore: async () => ({
    encodeBase64: io.read,
    resolvePreviewUrl: io.preview,
    releasePreviewUrl: io.release,
  }),
}));
vi.mock("./export", () => ({ saveReviewArchive: io.save }));
vi.mock("expo-sharing", async () => {
  const web = (await import("expo-sharing/src/SharingNativeModule.web")).default;
  return { isAvailableAsync: web.isAvailableAsync, shareAsync: web.shareAsync };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.fontScale]),
      ),
    } as typeof theme;
  };
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
// Only device modal registration is replaced. Content, fields and buttons are shipped UI owners.
vi.mock("@/components/adaptive-modal-sheet", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/adaptive-modal-sheet")>();
  const { AdaptiveTextInput } = await import("@/components/adaptive-text-input");
  return {
    ...real,
    AdaptiveTextInput,
    AdaptiveModalSheet: ({
      visible,
      header,
      children,
      footer,
      onClose,
    }: {
      visible: boolean;
      header?: { title: string; subtitle?: string };
      children?: React.ReactNode;
      footer?: React.ReactNode;
      onClose?: () => void;
    }) =>
      createElement(
        "section",
        { "data-testid": "review-packet-sheet", hidden: !visible },
        createElement("h1", null, header?.title),
        createElement("p", null, header?.subtitle),
        createElement("button", {
          type: "button",
          "aria-label": i18n.t("common.actions.close"),
          onClick: onClose,
        }),
        children,
        footer,
      ),
  };
});
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useSegments: () => [],
  useFocusEffect: () => undefined,
  usePathname: () => "/",
  router: { push: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
}));

const scope: ReviewScope = {
  serverId: "host",
  project: "Readable timer",
  computer: "Studio computer",
  cwd: "/project",
  workspaceId: "workspace-1",
};

for (const width of [1280, 390, 320]) {
  test(`saved historical run feeds existing repair/export without replacing latest ${width}`, async () => {
    fixture.width = width;
    fixture.fontScale = width === 320 ? 1.3 : 1;
    fixture.theme = width === 1280 ? "light" : "dark";
    await page.viewport(width, 900);
    const disk = verificationMemoryStorage();
    const journal = createVerificationRunJournal(disk);
    const saved = {
      ...verificationFixture(width),
      scope: { ...scope, projectId: "history-project" },
    };
    if (width === 320 && saved.result) {
      saved.result = {
        ...saved.result,
        reporter: "playwright-json",
        selection: "tests/checkout-with-a-long-descriptive-workflow-name.spec.ts",
      };
    }
    await journal.save(saved);
    const latest = failedTestReceipt();
    const run = {
      runId: latest.runId,
      terminalId: "latest-tests",
      path: `.lyre/review-evidence/${latest.runId}.json`,
    };
    useTestEvidenceStore.getState().started(scope, run);
    useTestEvidenceStore.getState().received(scope, run.runId, latest);
    useTestEvidenceStore.getState().checked(scope, run.runId, latest.after, latest.finishedAt!);
    const runtime = healthyClient();
    const client = {
      ...runtime.client,
      fetchWorkspaces: vi.fn(async () => ({
        entries: [
          { id: scope.workspaceId, projectId: "history-project", workspaceDirectory: scope.cwd },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      })),
      fetchAgent: vi.fn(async () => null),
      fetchAgentHistory: vi.fn(),
      fetchAgentTimeline: vi.fn(),
      readFile: vi.fn(async () => {
        throw new Error("receipt already collected");
      }),
      deleteFileEntry: vi.fn(),
      listTerminals: vi.fn(),
      createTerminal: vi.fn(),
    } as unknown as ReviewClient;
    const onRepair = vi.fn(async (_text: string) => undefined);
    const props = propsFor(client, {
      verificationJournal: journal,
      verificationContext: { projectId: "history-project" },
      onRepair,
    });
    const { container, render } = mount(props);
    await expect.element(page.getByTestId(`verification-run-${saved.run.runId}`)).toBeVisible();
    await expect
      .poll(() => page.getByTestId(`verification-run-${saved.run.runId}`).element().textContent)
      .toContain(i18n.t("workspace.git.pr.accessibility.checkStatus.failed"));
    if (saved.result?.selection) {
      await expect
        .element(page.getByTestId(`verification-run-${saved.run.runId}`))
        .toHaveTextContent(`Recorded check: ${saved.result.selection}`);
    }
    await page.getByRole("button", { name: "Review this run", exact: true }).click();
    await expect
      .poll(() => page.getByTestId("review-test-evidence").element().textContent)
      .toContain("Content: unknown");
    await page.getByRole("button", { name: "Select Failed check 1", exact: true }).click();
    await page.getByTestId("review-test-repair").click();
    expect(onRepair.mock.calls[0]![0]).toContain("Evidence: unknown");
    if (saved.result?.selection) {
      expect(onRepair.mock.calls[0]![0]).toContain(`Recorded check: ${saved.result.selection}`);
      expect(onRepair.mock.calls[0]![0]).toContain("project-local Playwright (selected file)");
    }
    await page.getByTestId("review-packet-capture").click();
    await page.getByTestId("review-packet-export").click();
    await expect.poll(() => io.save.mock.calls.length).toBe(1);
    const exported = JSON.parse(strFromU8(unzipSync(io.save.mock.calls[0]![0])["review.json"]!));
    expect(exported.testEvidence).toMatchObject({
      result: { runId: saved.run.runId },
      freshness: "unknown",
      checkedAt: null,
    });
    if (saved.result?.selection)
      expect(exported.testEvidence.result.selection).toBe(saved.result.selection);
    expect(
      useTestEvidenceStore.getState().records[
        JSON.stringify([scope.serverId, scope.cwd, scope.workspaceId])
      ]!.run.runId,
    ).toBe(run.runId);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    render({ ...props, visible: false });
    useTestEvidenceStore.setState({ records: {} });
    render({ ...props, verificationJournal: createVerificationRunJournal(disk) });
    await expect.element(page.getByTestId(`verification-run-${saved.run.runId}`)).toBeVisible();
    if (saved.result?.selection) {
      await expect
        .element(page.getByTestId(`verification-run-${saved.run.runId}`))
        .toHaveTextContent(`Recorded check: ${saved.result.selection}`);
    }
    expect(
      (client as unknown as { createTerminal: ReturnType<typeof vi.fn> }).createTerminal,
    ).not.toHaveBeenCalled();
  });
}
function healthyClient() {
  const getCheckoutStatus = vi.fn(async () => ({
    isGit: true,
    currentBranch: "improve-timer",
    error: null,
  }));
  const getCheckoutDiff = vi.fn(async () => ({
    files: [{ path: "src/timer.tsx", additions: 24, deletions: 6, status: "modified" }],
    error: null,
  }));
  const verifyWorkspaceScripts = vi.fn(async () => ({
    scripts: [
      {
        scriptName: "App preview",
        type: "service",
        lifecycle: "running",
        verification: { code: "HTTP_OK", httpStatus: 200 },
      },
    ],
    error: null,
  }));
  return {
    client: {
      getCheckoutStatus,
      getCheckoutDiff,
      verifyWorkspaceScripts,
    } as unknown as ReviewClient,
    getCheckoutStatus,
    getCheckoutDiff,
    verifyWorkspaceScripts,
  };
}
const images: readonly ReviewScreenshot[] = Array.from({ length: 10 }, (_, index) => ({
  id: `image-${index + 1}`,
  label: `Screenshot ${index + 1}`,
  annotation: index === 0 ? "Primary action stays visible" : undefined,
  capturedAt: 1790900000000,
  metadata: {
    id: `image-${index + 1}`,
    mimeType: "image/png",
    storageType: "web-indexeddb" as const,
    storageKey: `image-${index + 1}`,
    byteSize: 68,
    createdAt: 1790900000000,
  },
}));
const mounts: { container: HTMLDivElement; root: Root }[] = [];
const consoleCollectors: ReturnType<typeof attachPreviewErrorEvidence>[] = [];
function mount(props: ReviewPacketSheetProps, expandDetails = true) {
  const container = document.createElement("div");
  container.dataset.testid = "review-packet-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 620)}px`,
    boxSizing: "border-box",
    padding: "16px",
    background: fixture.theme === "dark" ? "#18181b" : "#fff",
    color: fixture.theme === "dark" ? "#fafafa" : "#18181b",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = (next: ReviewPacketSheetProps) =>
    act(() => root.render(createElement(StrictMode, null, createElement(ReviewPacketSheet, next))));
  render(props);
  // Existing detail/denial cases exercise the expanded owners. The dedicated
  // UX cases use the default collapsed presentation through real modal tests.
  if (expandDetails) {
    act(() => {
      for (const toggle of container.querySelectorAll<HTMLElement>(
        '[data-testid^="review-section-"][data-testid$="-toggle"]',
      )) {
        if (toggle.getAttribute("aria-expanded") === "false") toggle.click();
      }
    });
  }
  mounts.push({ container, root });
  return { container, render };
}
const propsFor = (
  client: ReviewClient | null,
  overrides: Partial<ReviewPacketSheetProps> = {},
): ReviewPacketSheetProps => ({
  client,
  scope,
  visible: true,
  screenshots: [],
  onClose: vi.fn(),
  ...overrides,
});
beforeAll(async () => {
  const store = new HostRuntimeStore({ automaticConnections: false });
  vi.spyOn(store, "getSnapshot").mockImplementation(
    (serverId): HostRuntimeSnapshot => ({
      serverId,
      activeConnectionId: null,
      activeConnection: null,
      connectionStatus: fixture.connection,
      client: null,
      lastError: null,
      lastOnlineAt: null,
      agentDirectoryStatus: "idle",
      agentDirectoryError: null,
      hasEverLoadedAgentDirectory: false,
      hasEverSettledConnection: false,
      probeByConnectionId: new Map(),
      clientGeneration: 0,
      connectionEpoch: 0,
    }),
  );
  vi.mocked(getHostRuntimeStore).mockReturnValue(store);
  vi.mocked(useHostRuntimeConnectionStatus).mockImplementation(() => fixture.connection);
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  for (const collector of consoleCollectors.splice(0)) collector.dispose();
  useTestEvidenceStore.setState({ records: {} });
  for (const { root, container } of mounts.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
  fixture.theme = "light";
  fixture.width = 1280;
  fixture.fontScale = 1;
  fixture.connection = "online";
  useSessionStore.getState().clearSession("host");
  io.read
    .mockReset()
    .mockResolvedValue(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
    );
  io.save.mockReset().mockResolvedValue(undefined);
  io.preview.mockClear();
  io.release.mockClear();
});

function seedConversation() {
  const agent: Agent = {
    serverId: "host",
    id: "agent",
    provider: "codex",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastUserMessageAt: new Date(1),
    lastActivityAt: new Date(2),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: "Improve timer",
    cwd: scope.cwd,
    workspaceId: scope.workspaceId,
    model: null,
    parentAgentId: null,
    labels: {},
    requiresAttention: false,
  };
  const store = useSessionStore.getState();
  store.initializeSession("host", null);
  store.updateSessionServerInfo("host", {
    serverId: "host",
    hostname: "Studio computer",
    version: "test",
    permissions: ["workspace.read", "workspace.write"],
  });
  store.setAgents("host", new Map([[agent.id, agent]]));
}

for (const theme of ["light", "dark"])
  for (const width of [390, 1280]) {
    test(`focused result opens the existing review sheet ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      seedConversation();
      const runtime = healthyClient();
      const container = document.createElement("div");
      container.dataset.testid = "review-flow-surface";
      Object.assign(container.style, {
        width: `${Math.min(width, 620)}px`,
        background: theme === "dark" ? "#18181b" : "#fff",
      });
      document.body.append(container);
      const root = createRegistriesRoot(container);
      mounts.push({ root, container });
      const target = { serverId: "host", workspaceId: scope.workspaceId!, agentId: "agent" };
      const next = vi.fn();
      function Flow({
        synchronized = true,
        agentId = "agent",
      }: {
        synchronized?: boolean;
        agentId?: string;
      }) {
        const [visible, setVisible] = useState(false);
        const currentTarget = useMemo(() => ({ ...target, agentId }), [agentId]);
        const open = useCallback(() => setVisible(true), []);
        const close = useCallback(() => setVisible(false), []);
        const changes = useCallback(() => {
          close();
          next("changes");
        }, [close]);
        const tryApp = useCallback(() => {
          close();
          next("try");
        }, [close]);
        return (
          <WorkspaceReviewProvider target={currentTarget} active onOpen={open}>
            <ConversationReviewEntry
              {...target}
              cwd={scope.cwd}
              focused
              synchronized={synchronized}
            />
            <ReviewPacketSheet
              {...propsFor(runtime.client)}
              visible={visible}
              onClose={close}
              onReviewChanges={changes}
              onTryApp={tryApp}
            />
          </WorkspaceReviewProvider>
        );
      }
      act(() => root.render(<Flow />));
      await expect
        .element(page.getByRole("button", { name: "Review result", exact: true }))
        .toBeVisible();
      await page.getByRole("button", { name: "Review result", exact: true }).click();
      await expect.element(page.getByTestId("review-packet-capture")).toBeVisible();
      await expect.element(page.getByTestId("review-packet-changes")).not.toBeInTheDocument();
      await expect.element(page.getByTestId("review-packet-try")).not.toBeInTheDocument();
      expect(runtime.getCheckoutStatus).not.toHaveBeenCalled();
      expect(runtime.verifyWorkspaceScripts).not.toHaveBeenCalled();
      expect(container.textContent).not.toContain("tests passed");
      await page.getByRole("button", { name: "Close", exact: true }).click();
      expect(next).not.toHaveBeenCalled();
      await expect.element(page.getByTestId("review-packet-sheet")).not.toBeVisible();
      fixture.connection = "offline";
      act(() => root.render(<Flow />));
      await expect
        .element(page.getByRole("button", { name: "Review result", exact: true }))
        .toBeDisabled();
      await expect
        .element(page.getByText("Reconnect this computer to review the result."))
        .toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.getByTestId("review-flow-surface").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/review-result-${theme}-${width}.png`,
      });
      fixture.connection = "online";
      act(() => root.render(<Flow synchronized={false} />));
      await expect
        .element(page.getByRole("button", { name: "Review result", exact: true }))
        .toBeDisabled();
      act(() => root.render(<Flow agentId="new-focused-conversation" />));
      await expect.element(page.getByTestId("conversation-review-entry")).not.toBeInTheDocument();
    });
  }

test("same-workspace conversation changes retain notes and image selection while repair uses the current callback", async () => {
  const runtime = healthyClient();
  const receipt = failedTestReceipt();
  const run = {
    runId: receipt.runId,
    terminalId: "tests",
    path: ".lyre/review-evidence/result.json",
  };
  useTestEvidenceStore.getState().started(scope, run);
  useTestEvidenceStore.getState().received(scope, run.runId, receipt);
  const oldRepair = vi.fn(async () => undefined);
  const newRepair = vi.fn(async () => undefined);
  const first = propsFor(runtime.client, {
    screenshots: images.slice(0, 1),
    onRepair: oldRepair,
    conversation: { serverId: "host", workspaceId: scope.workspaceId!, agentId: "old" },
  });
  const { container, render } = mount(first);
  await page
    .getByTestId("review-packet-notes")
    .fill("Keep these review notes while inspecting another conversation.");
  await page
    .getByRole("button", {
      name: i18n.t("reviewPacket.select", { name: "Screenshot 1" }),
      exact: true,
    })
    .click();
  render({
    ...first,
    onRepair: newRepair,
    conversation: { ...first.conversation!, agentId: "new" },
  });
  await expect
    .element(page.getByTestId("review-packet-notes"))
    .toHaveValue("Keep these review notes while inspecting another conversation.");
  await expect
    .element(
      page.getByRole("button", {
        name: i18n.t("reviewPacket.select", { name: "Screenshot 1" }),
        exact: true,
      }),
    )
    .toHaveTextContent(i18n.t("reviewPacket.selected"));
  await page.getByRole("button", { name: "Select Failed check 1", exact: true }).click();
  await page.getByTestId("review-test-repair").click();
  expect(oldRepair).not.toHaveBeenCalled();
  expect(newRepair).toHaveBeenCalledOnce();
  expect(container.textContent).toContain("unsent draft");
});

test("pending capture disables capture and keeps export unavailable until evidence arrives", async () => {
  let finish!: (value: { isGit: boolean; currentBranch: string; error: null }) => void;
  const runtime = healthyClient();
  runtime.getCheckoutStatus.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const next = vi.fn();
  mount(propsFor(runtime.client, { onReviewChanges: next, onTryApp: next }));
  await page.getByTestId("review-packet-capture").click();
  await expect.element(page.getByTestId("review-packet-capture")).toBeDisabled();
  await expect.element(page.getByTestId("review-packet-export")).not.toBeInTheDocument();
  await expect.element(page.getByTestId("review-packet-changes")).not.toBeInTheDocument();
  await expect.element(page.getByTestId("review-packet-try")).not.toBeInTheDocument();
  expect(next).not.toHaveBeenCalled();
  finish({ isGit: true, currentBranch: "timer", error: null });
  await expect.element(page.getByTestId("review-packet-capture")).toBeEnabled();
  await expect.element(page.getByTestId("review-packet-export")).toBeEnabled();
  expect(next).not.toHaveBeenCalled();
});

test("duplicate screenshot labels have distinct include and preview actions", async () => {
  const runtime = healthyClient();
  const duplicates = [
    { ...images[0]!, label: "Screenshot" },
    { ...images[1]!, label: "Screenshot" },
  ];
  const { container } = mount(propsFor(runtime.client, { screenshots: duplicates }));
  const firstName = i18n.t("reviewPacket.imageName", { name: "Screenshot", number: 1 });
  const secondName = i18n.t("reviewPacket.imageName", { name: "Screenshot", number: 2 });
  await expect
    .element(
      page.getByRole("button", {
        name: i18n.t("reviewPacket.viewImage", { name: firstName }),
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByRole("button", {
        name: i18n.t("reviewPacket.viewImage", { name: secondName }),
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.poll(() => container.querySelectorAll("img").length).toEqual(2);
  await page
    .getByRole("button", { name: i18n.t("reviewPacket.select", { name: secondName }), exact: true })
    .click();
  expect(io.read).not.toHaveBeenCalled();
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => io.save.mock.calls.length).toEqual(1);
  expect(io.read.mock.calls.map((call) => call[0])).toEqual([
    { attachment: duplicates[1]!.metadata },
  ]);
});

test("opening review performs no capture, byte read or invitation operation", async () => {
  const runtime = healthyClient();
  const { container } = mount(propsFor(runtime.client, { screenshots: images }));
  expect(runtime.getCheckoutStatus).not.toHaveBeenCalled();
  expect(runtime.getCheckoutDiff).not.toHaveBeenCalled();
  expect(runtime.verifyWorkspaceScripts).not.toHaveBeenCalled();
  expect(io.read).not.toHaveBeenCalled();
  expect(io.save).not.toHaveBeenCalled();
  expect(container.querySelector('[data-testid="review-packet-export"]')).toEqual(null);
  expect(container.querySelector('[data-testid="review-packet-share"]')).toEqual(null);
  expect(container.querySelector('[data-testid="review-packet-close"]')).toEqual(null);
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  expect(runtime.getCheckoutStatus).toHaveBeenCalledWith(scope.cwd);
  expect(runtime.verifyWorkspaceScripts).toHaveBeenCalledWith(scope.workspaceId);
  expect(io.read).not.toHaveBeenCalled();
  expect(io.save).not.toHaveBeenCalled();
});

test("unavailable capture results stay distinct from a successful empty result", async () => {
  const client = {
    getCheckoutStatus: async () => {
      throw new Error("OFFLINE");
    },
    getCheckoutDiff: async () => {
      throw new Error("DENIED");
    },
    verifyWorkspaceScripts: async () => {
      throw new Error("OFFLINE");
    },
  } as unknown as ReviewClient;
  const { container } = mount(propsFor(client));
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("PREVIEW_CHECKS_UNAVAILABLE");
  expect(container.textContent).toContain("CHANGED_FILES_UNAVAILABLE");
  expect(container.textContent).not.toContain(i18n.t("reviewPacket.noChecks"));
  expect(container.textContent).not.toContain(i18n.t("reviewPacket.noFiles"));
});

test("selects up to eight screenshots and reads only selected images when exporting", async () => {
  const runtime = healthyClient();
  const { container } = mount(propsFor(runtime.client, { screenshots: images }));
  for (const image of images.slice(0, 8))
    await page
      .getByRole("button", {
        name: i18n.t("reviewPacket.select", { name: image.label }),
        exact: true,
      })
      .click();
  expect(io.read).not.toHaveBeenCalled();
  const ninth = page.getByRole("button", {
    name: i18n.t("reviewPacket.select", { name: "Screenshot 9" }),
    exact: true,
  });
  await expect.element(ninth).toBeDisabled();
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => io.save.mock.calls.length).toEqual(1);
  expect(io.read.mock.calls.map((call) => call[0])).toEqual(
    images.slice(0, 8).map((image) => ({ attachment: image.metadata })),
  );
  const packet = JSON.parse(
    new TextDecoder().decode(unzipSync(io.save.mock.calls[0]![0])["review.json"]),
  );
  expect(packet.screenshots).toHaveLength(8);
});

test("export failure retains notes and selected screenshots for a useful retry", async () => {
  const runtime = healthyClient();
  io.save.mockRejectedValueOnce(new Error("EXPORT_FAILED"));
  const { container } = mount(propsFor(runtime.client, { screenshots: images }));
  await page.getByTestId("review-packet-notes").fill("Review the timer at narrow widths.");
  await page
    .getByRole("button", {
      name: i18n.t("reviewPacket.select", { name: "Screenshot 1" }),
      exact: true,
    })
    .click();
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => container.textContent).toContain(i18n.t("reviewPacket.failed"));
  expect(
    container.querySelector<HTMLTextAreaElement>('[data-testid="review-packet-notes"]')!.value,
  ).toEqual("Review the timer at narrow widths.");
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => io.save.mock.calls.length).toEqual(2);
  const packet = JSON.parse(
    new TextDecoder().decode(unzipSync(io.save.mock.calls[1]![0])["review.json"]),
  );
  expect(packet.notes).toEqual("Review the timer at narrow widths.");
  expect(packet.screenshots).toHaveLength(1);
});

test("notes survive refresh and a hidden sheet while late capture cannot paint another client", async () => {
  const runtime = healthyClient();
  const props = propsFor(runtime.client);
  const { container, render } = mount(props);
  await page.getByTestId("review-packet-notes").fill("Keep my review notes.");
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => runtime.getCheckoutDiff.mock.calls.length).toEqual(2);
  render({ ...props, visible: false });
  render(props);
  expect(
    container.querySelector<HTMLTextAreaElement>('[data-testid="review-packet-notes"]')!.value,
  ).toEqual("Keep my review notes.");
  let complete!: (result: unknown) => void;
  const stale = {
    getCheckoutStatus: async () => ({ isGit: true, currentBranch: "stale" }),
    getCheckoutDiff: () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
    verifyWorkspaceScripts: async () => ({ scripts: [] }),
  } as unknown as ReviewClient;
  render({ ...props, client: stale });
  await page.getByTestId("review-packet-capture").click();
  render({ ...props, client: null });
  complete({ files: [{ path: "stale-client.tsx", additions: 1, deletions: 0 }] });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(container.textContent).not.toContain("stale-client.tsx");
  expect(container.querySelector('[data-testid="review-packet-export"]')).toEqual(null);
});

test("hiding during image preparation prevents a late export action", async () => {
  const runtime = healthyClient();
  let complete!: (value: string) => void;
  io.read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const props = propsFor(runtime.client, { screenshots: images });
  const { container, render } = mount(props);
  await page
    .getByRole("button", {
      name: i18n.t("reviewPacket.select", { name: "Screenshot 1" }),
      exact: true,
    })
    .click();
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("src/timer.tsx");
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => io.read.mock.calls.length).toEqual(1);
  render({ ...props, visible: false });
  complete(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP4sAAAAASUVORK5CYII=",
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(io.save).not.toHaveBeenCalled();
  render(props);
  expect(container.textContent).not.toContain(i18n.t("reviewPacket.exported"));
});

for (const theme of ["light", "dark"] as const)
  for (const width of [320, 390, 1280]) {
    test(`review packet ${theme} ${width} at enlarged text`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.fontScale = 1.5;
      await page.viewport(width, 844);
      const runtime = healthyClient();
      const { container } = mount(
        propsFor(runtime.client, {
          screenshots: images.slice(0, 2),
          onReviewChanges: vi.fn(),
          onTryApp: vi.fn(),
          scope: {
            ...scope,
            project: "An accessible timer project with a descriptive name",
            computer: "My development computer with a descriptive name",
          },
        }),
      );
      await page
        .getByTestId("review-packet-notes")
        .fill(
          "Primary actions remain readable on compact devices. Verify the loading and recovery states before sharing.",
        );
      await page.getByTestId("review-packet-capture").click();
      await expect.poll(() => container.textContent).toContain("src/timer.tsx");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      const right = container.getBoundingClientRect().right;
      const controls = [
        ...container.querySelectorAll<HTMLElement>('[role="button"], textarea'),
      ].filter((control) => control.getClientRects().length > 0);
      expect(controls.length).toBeGreaterThan(0);
      for (const control of controls) {
        expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(right + 1);
        expect(control.scrollWidth).toBeLessThanOrEqual(control.clientWidth + 1);
        expect(control.getBoundingClientRect().height).toBeGreaterThanOrEqual(
          width < 700 ? 44 : 28,
        );
      }
      expect(io.save).not.toHaveBeenCalled();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      await page.viewport(width, Math.ceil(container.getBoundingClientRect().height) + 320);
      window.scrollTo({ top: 0 });
      await page.getByTestId("review-packet-surface").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/review-packet-${theme}-${width}-large-text.png`,
      });
    });
  }

test("native review StrictMode remount restores actual inspect dispatch without automatic start", async () => {
  const runtime = healthyClient();
  const nativeReview = vi.fn(async (request: { action: string }) => ({
    requestId: "review",
    agentId: "agent",
    supported: true,
    token: request.action === "inspect" ? "strict-token" : null,
    turnId: request.action === "start" ? "native-turn" : null,
    error: null,
  }));
  Object.assign(runtime.client, { nativeReview });
  const onClose = vi.fn(),
    onRepair = vi.fn();
  const initial = propsFor(runtime.client, {
    onClose,
    onRepair,
    conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
  });
  // mount uses the actual React StrictMode setup/cleanup/setup lifecycle.
  const { render } = mount(initial);
  expect(nativeReview).not.toHaveBeenCalled();
  await page.getByTestId("native-review-inspect").click();
  await expect.poll(() => nativeReview.mock.calls.length).toBe(1);
  expect(nativeReview).toHaveBeenCalledWith({
    agentId: "agent",
    workspaceId: scope.workspaceId,
    cwd: scope.cwd,
    action: "inspect",
  });
  await expect.element(page.getByTestId("native-review-start")).toBeVisible();
  render(initial);
  expect(nativeReview).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  expect(onRepair).not.toHaveBeenCalled();
  await page.getByTestId("native-review-start").click();
  await expect.poll(() => nativeReview.mock.calls.length).toBe(2);
  expect(nativeReview).toHaveBeenLastCalledWith({
    agentId: "agent",
    workspaceId: scope.workspaceId,
    cwd: scope.cwd,
    action: "start",
    token: "strict-token",
    target: { type: "uncommittedChanges" },
  });
});

for (const [theme, width, kind] of [
  ["light", 1280, "changes"],
  ["dark", 390, "branch"],
  ["dark", 320, "commit"],
] as const) {
  test(`native review qualified target preserves notes and unsent draft ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const runtime = healthyClient();
    const nativeReview = vi.fn(async (request: { action: string }) => ({
      requestId: "review",
      agentId: "agent",
      supported: true,
      token: request.action === "inspect" ? "bound-token" : null,
      turnId: request.action === "start" ? "native-turn" : null,
      error: null,
    }));
    Object.assign(runtime.client, { nativeReview });
    const onRepair = vi.fn(),
      onClose = vi.fn();
    const initial = propsFor(runtime.client, {
      onClose,
      onRepair,
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    });
    const { container } = mount(initial);
    await page.getByTestId("review-packet-notes").fill("Keep my review notes and composer draft");
    expect(nativeReview).not.toHaveBeenCalled();
    await page.getByTestId("native-review-inspect").click();
    await expect.element(page.getByTestId("native-review-start")).toBeVisible();
    let target: object = { type: "uncommittedChanges" };
    if (kind === "branch") {
      await page.getByRole("button", { name: "Compare branch", exact: true }).click();
      await expect.element(page.getByTestId("native-review-start")).toBeDisabled();
      await page.getByTestId("native-review-branch").fill("main..other");
      expect(page.getByTestId("native-review-branch").element()).toHaveProperty(
        "value",
        "main..other",
      );
      await expect.element(page.getByTestId("native-review-start")).toBeDisabled();
      await page.getByTestId("native-review-branch").fill("origin/main");
      expect(page.getByTestId("native-review-branch").element()).toHaveProperty(
        "value",
        "origin/main",
      );
      await page.getByRole("button", { name: "Commit", exact: true }).click();
      await page.getByTestId("native-review-commit").fill("commit draft");
      await page.getByRole("button", { name: "Compare branch", exact: true }).click();
      expect(page.getByTestId("native-review-branch").element()).toHaveProperty(
        "value",
        "origin/main",
      );
      target = { type: "baseBranch", branch: "origin/main" };
    } else if (kind === "commit") {
      await page.getByRole("button", { name: "Commit", exact: true }).click();
      await page.getByTestId("native-review-commit").fill("abc123");
      expect(page.getByTestId("native-review-commit").element()).toHaveProperty("value", "abc123");
      await expect.element(page.getByTestId("native-review-start")).toBeDisabled();
      await page.getByTestId("native-review-commit").fill("a".repeat(40));
      expect(page.getByTestId("native-review-commit").element()).toHaveProperty(
        "value",
        "a".repeat(40),
      );
      await page.getByRole("button", { name: "Compare branch", exact: true }).click();
      await page.getByTestId("native-review-branch").fill("branch draft");
      await page.getByTestId("review-section-native-toggle").click();
      await expect.element(page.getByTestId("native-review-branch")).not.toBeVisible();
      await page.getByTestId("review-section-native-toggle").click();
      expect(page.getByTestId("native-review-branch").element()).toHaveProperty(
        "value",
        "branch draft",
      );
      // Folding retires availability, while the target and unfinished fields remain.
      await page.getByTestId("native-review-inspect").click();
      await expect.element(page.getByTestId("native-review-start")).toBeVisible();
      await page.getByRole("button", { name: "Commit", exact: true }).click();
      expect(page.getByTestId("native-review-commit").element()).toHaveProperty(
        "value",
        "a".repeat(40),
      );
      target = { type: "commit", sha: "a".repeat(40) };
    }
    expect(container.textContent).toContain(
      "Path, pull request and custom review scopes are unavailable",
    );
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    await page.getByTestId("native-review").screenshot({
      path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/native-review-${theme}-${width}.png`,
    });
    await page.getByTestId("native-review-start").click();
    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    expect(nativeReview).toHaveBeenLastCalledWith({
      agentId: "agent",
      workspaceId: scope.workspaceId,
      cwd: scope.cwd,
      action: "start",
      token: "bound-token",
      target,
    });
    expect(onRepair).not.toHaveBeenCalled();
    expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
      "value",
      "Keep my review notes and composer draft",
    );
  });
}
test("native review retires hidden, offline and changed-conversation inspection responses", async () => {
  const runtime = healthyClient();
  let complete!: (value: unknown) => void;
  const nativeReview = vi.fn(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  Object.assign(runtime.client, { nativeReview });
  const initial = propsFor(runtime.client, {
    conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
  });
  const { container, render } = mount(initial);
  await page.getByTestId("review-packet-notes").fill("Retain notes");
  await page.getByTestId("native-review-inspect").click();
  render({ ...initial, visible: false });
  complete({ supported: true, token: "stale-token", error: null });
  await Promise.resolve();
  render({
    ...initial,
    conversation: { ...initial.conversation!, agentId: "new-agent" },
    verificationContext: { access: "offline" },
  });
  await page.getByTestId("native-review-inspect").click();
  expect(nativeReview).toHaveBeenCalledOnce();
  expect(container.querySelector('[data-testid="native-review-start"]')).toBeNull();
  expect(page.getByTestId("review-packet-notes").element()).toHaveProperty("value", "Retain notes");
});
for (const [code, remedy, thrown] of [
  ["NATIVE_REVIEW_ACCESS_DENIED", "requires a Full Access connection", false],
  ["NATIVE_REVIEW_CAPABILITY_UNKNOWN", "support could not be confirmed", true],
  ["NATIVE_REVIEW_BUSY", "busy or waiting for input", false],
  ["NATIVE_REVIEW_HOST_UNSUPPORTED", "Update Amble on the connected computer", true],
  ["NATIVE_REVIEW_REFRESH_REQUIRED", "expired or changed", false],
  ["NATIVE_REVIEW_UNAVAILABLE", "unavailable for this provider or runtime", false],
] as const) {
  test(`native review gives ${code} its own recovery without automatic retry`, async () => {
    const runtime = healthyClient();
    const nativeReview = vi.fn(async () => {
      if (thrown) throw new Error(code);
      return {
        requestId: "review",
        agentId: "agent",
        supported: false,
        token: null,
        turnId: null,
        error: code,
      };
    });
    Object.assign(runtime.client, { nativeReview });
    const onClose = vi.fn(),
      onRepair = vi.fn();
    const initial = propsFor(runtime.client, {
      onClose,
      onRepair,
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    });
    const { container, render } = mount(initial);
    await page.getByTestId("review-packet-notes").fill("Keep my review notes");
    await page.getByTestId("native-review-inspect").click();
    await expect
      .poll(() => page.getByTestId("native-review-error").element().textContent)
      .toContain(remedy);
    expect(page.getByTestId("native-review-error").element().textContent).toContain(code);
    render(initial);
    expect(nativeReview).toHaveBeenCalledOnce();
    expect(nativeReview).toHaveBeenCalledWith({
      agentId: "agent",
      workspaceId: scope.workspaceId,
      cwd: scope.cwd,
      action: "inspect",
    });
    expect(container.querySelector('[data-testid="native-review-start"]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onRepair).not.toHaveBeenCalled();
    expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
      "value",
      "Keep my review notes",
    );
  });
}
test("native review redacts unknown diagnostics and never retries an unconfirmed start", async () => {
  const runtime = healthyClient();
  const privateError = "NATIVE_REVIEW_ACCESS_DENIED /private/account/secret-token";
  const nativeReview = vi.fn(async (request: { action: string }) => {
    if (request.action === "start") throw new Error(privateError);
    return {
      requestId: "review",
      agentId: "agent",
      supported: true,
      token: "token",
      turnId: null,
      error: null,
    };
  });
  Object.assign(runtime.client, { nativeReview });
  const onClose = vi.fn(),
    onRepair = vi.fn();
  const { container } = mount(
    propsFor(runtime.client, {
      onClose,
      onRepair,
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    }),
  );
  await page.getByTestId("native-review-inspect").click();
  await expect.element(page.getByTestId("native-review-start")).toBeVisible();
  await page.getByRole("button", { name: "Compare branch", exact: true }).click();
  await page.getByTestId("native-review-branch").fill("main");
  await page.getByTestId("native-review-start").click();
  await expect
    .poll(() => page.getByTestId("native-review-error").element().textContent)
    .toContain("NATIVE_REVIEW_START_UNKNOWN");
  expect(container.textContent).not.toContain("secret-token");
  expect(container.textContent).not.toContain("/private/account");
  expect(nativeReview).toHaveBeenCalledTimes(2);
  expect(onClose).not.toHaveBeenCalled();
  expect(onRepair).not.toHaveBeenCalled();
  expect(page.getByTestId("native-review-branch").element()).toHaveProperty("value", "main");
});
test("native review uses generic redacted recovery for an unknown inspection diagnostic", async () => {
  const runtime = healthyClient();
  const nativeReview = vi.fn(async () => ({
    requestId: "review",
    agentId: "agent",
    supported: false,
    token: null,
    turnId: null,
    error: "/private/account/secret-token",
  }));
  Object.assign(runtime.client, { nativeReview });
  const { container } = mount(
    propsFor(runtime.client, {
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    }),
  );
  await page.getByTestId("native-review-inspect").click();
  await expect
    .poll(() => page.getByTestId("native-review-error").element().textContent)
    .toContain("NATIVE_REVIEW_UNAVAILABLE");
  expect(container.textContent).not.toContain("secret-token");
  expect(nativeReview).toHaveBeenCalledOnce();
});

test("native review unavailable or unknown starts preserve inputs without automatic retry", async () => {
  const runtime = healthyClient();
  const nativeReview = vi.fn(async (request: { action: string }) => ({
    requestId: "review",
    agentId: "agent",
    supported: request.action === "inspect",
    token: request.action === "inspect" ? "token" : null,
    turnId: null,
    error: request.action === "start" ? "NATIVE_REVIEW_START_UNKNOWN" : null,
  }));
  Object.assign(runtime.client, { nativeReview });
  const onClose = vi.fn();
  const { container, render } = mount(
    propsFor(runtime.client, {
      onClose,
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    }),
  );
  await page.getByTestId("native-review-inspect").click();
  await expect.element(page.getByTestId("native-review-start")).toBeVisible();
  await page.getByRole("button", { name: "Compare branch", exact: true }).click();
  await page.getByTestId("native-review-branch").fill("main");
  await page.getByTestId("native-review-start").click();
  await expect.poll(() => container.textContent).toContain("NATIVE_REVIEW_START_UNKNOWN");
  expect(nativeReview).toHaveBeenCalledTimes(2);
  expect(onClose).not.toHaveBeenCalled();
  expect(page.getByTestId("native-review-branch").element()).toHaveProperty("value", "main");
  render(
    propsFor(null, {
      conversation: { serverId: scope.serverId, workspaceId: scope.workspaceId, agentId: "agent" },
    }),
  );
  await expect.element(page.getByTestId("native-review-inspect")).toBeDisabled();
});

function failedTestReceipt(): TestEvidence {
  const identity = { revision: "a".repeat(40), content: "b".repeat(64) };
  return {
    version: 1,
    runId: "a".repeat(32),
    reporter: "vitest-json",
    startedAt: "2026-10-08T08:00:00Z",
    finishedAt: "2026-10-08T08:01:00Z",
    status: "failed",
    exitCode: 1,
    counts: { passed: 4, failed: 2, skipped: 1, total: 7 },
    before: identity,
    after: identity,
    failures: [
      { id: "one", label: "Failed check 1", file: "src/timer.test.ts" },
      { id: "two", label: "Failed check 2", file: "src/other.test.ts" },
    ],
  };
}
for (const theme of ["light", "dark"])
  for (const width of [1280, 390]) {
    test(`review test evidence and selected repair draft ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      const receipt = failedTestReceipt();
      const run = {
        runId: receipt.runId,
        terminalId: "tests-terminal",
        path: `.lyre/review-evidence/${receipt.runId}.json`,
      };
      useTestEvidenceStore.getState().started(scope, run);
      useTestEvidenceStore.getState().received(scope, run.runId, receipt);
      useTestEvidenceStore
        .getState()
        .checked(scope, run.runId, { ...receipt.after!, content: "c".repeat(64) });
      const onRepair = vi.fn(async (_text: string) => undefined);
      const runtime = healthyClient();
      const { container } = mount(propsFor(runtime.client, { onRepair }));
      await page.getByTestId("review-packet-capture").click();
      await expect.poll(() => container.textContent).toContain("4 passed");
      await expect.element(page.getByTestId("review-test-repair")).toBeDisabled();
      const evidence = page.getByTestId("review-test-evidence").element();
      evidence.scrollIntoView({ block: "center" });
      await expect.poll(() => evidence.textContent).toContain("stale");
      await page.getByRole("button", { name: "Select Failed check 1", exact: true }).click();
      await page.getByTestId("review-test-repair").click();
      expect(onRepair).toHaveBeenCalledOnce();
      expect(onRepair.mock.calls[0]![0]).toContain("src/timer.test.ts");
      expect(onRepair.mock.calls[0]![0]).not.toContain("src/other.test.ts");
      expect(onRepair.mock.calls[0]![0]).toContain("stale");
      await expect.poll(() => evidence.textContent).toContain("unsent draft");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.getByTestId("review-packet-surface").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/review-test-evidence-${theme}-${width}.png`,
      });
      await page.getByTestId("review-packet-export").click();
      await expect.poll(() => io.save.mock.calls.length).toBe(1);
      const archive = unzipSync(io.save.mock.calls[0]![0]);
      const exported = JSON.parse(strFromU8(archive["review.json"]!));
      expect(exported.testEvidence.result.exitCode).toBe(1);
      expect(exported.testEvidence.freshness).toBe("stale");
      expect(exported.testEvidence.result.counts.failed).toBe(2);
      expect(strFromU8(archive["review.md"]!)).toContain("Outcome: failed");
    });
  }

import { changedContentFingerprint } from "@/features/verification/project-tests";
test("a recorded check identifies its selected file in review and export", async () => {
  fixture.theme = "light";
  fixture.width = 390;
  await page.viewport(390, 844);
  const receipt: TestEvidence = {
    ...failedTestReceipt(),
    reporter: "playwright-json",
    selection: "tests/checkout.spec.ts",
    status: "passed",
    exitCode: 0,
    failures: [],
    counts: { passed: 1, failed: 0, skipped: 0, total: 1 },
  };
  const run = {
    runId: receipt.runId,
    terminalId: "recorded-check-terminal",
    path: `.lyre/review-evidence/${receipt.runId}.json`,
  };
  useTestEvidenceStore.getState().started(scope, run);
  useTestEvidenceStore.getState().received(scope, run.runId, receipt);
  const runtime = healthyClient();
  mount(propsFor(runtime.client));
  await expect
    .element(page.getByTestId("review-recorded-check"))
    .toHaveTextContent("Recorded check: tests/checkout.spec.ts");
  await expect
    .element(page.getByTestId("review-test-evidence"))
    .toHaveTextContent("project-local Playwright (selected file)");
  await page.getByTestId("review-packet-capture").click();
  await page.getByTestId("review-packet-export").click();
  await expect.poll(() => io.save.mock.calls.length).toBe(1);
  const archive = unzipSync(io.save.mock.calls[0]![0]);
  const exported = JSON.parse(strFromU8(archive["review.json"]!));
  expect(exported.testEvidence.result.selection).toBe("tests/checkout.spec.ts");
  expect(exported.testEvidence.result.counts.total).toBe(1);
  const text = strFromU8(archive["review.md"]!);
  expect(text).toContain("Recorded check: tests/checkout.spec.ts");
  expect(text).toContain("Command: project-local Playwright (selected file)");
  expect(text).not.toContain("Command: npm test");
});

test("authorized diff observation invalidates evidence, handles denial, and disposes when hidden", async () => {
  const receipt = failedTestReceipt();
  const baseline = {
    files: [{ path: "src/timer.ts", beforeContent: "old", afterContent: "new" }],
    error: null,
  };
  const fingerprint = changedContentFingerprint(baseline)!;
  const run = {
    runId: receipt.runId,
    terminalId: "tests-terminal",
    path: `.lyre/review-evidence/${receipt.runId}.json`,
  };
  useTestEvidenceStore.getState().started(scope, run, fingerprint);
  useTestEvidenceStore.getState().received(scope, run.runId, receipt);
  useTestEvidenceStore.getState().checked(scope, run.runId, receipt.after, receipt.finishedAt!);
  const runtime = healthyClient();
  let observer!: {
    snapshot(payload: typeof baseline): void;
    update(message: unknown): void;
    error(error: unknown): void;
  };
  const release = vi.fn(async () => undefined);
  const unsubscribe = vi.fn();
  runtime.client.observeCheckoutDiff = vi.fn(() => ({
    ready: Promise.resolve({ subscriptionId: "owned", ...baseline }),
    subscribe: (value: typeof observer) => {
      observer = value;
      value.snapshot(baseline);
      return unsubscribe;
    },
    release,
    subscriptionId: "owned",
  })) as unknown as NonNullable<ReviewClient["observeCheckoutDiff"]>;
  const initial = propsFor(runtime.client);
  const { container, render } = mount(initial);
  await expect.poll(() => container.textContent).toContain("Content: current");
  act(() =>
    observer.snapshot({
      ...baseline,
      files: [{ path: "src/timer.ts", beforeContent: "old", afterContent: "edited" }],
    }),
  );
  await expect.poll(() => container.textContent).toContain("Content: stale");
  act(() => observer.error(new Error("/private/credential-token")));
  await expect.poll(() => container.textContent).toContain("PROJECT_TESTS_EVIDENCE_UNAVAILABLE");
  expect(container.textContent).not.toContain("credential-token");
  const releasesBeforeHide = release.mock.calls.length;
  const detachesBeforeHide = unsubscribe.mock.calls.length;
  render({ ...initial, visible: false });
  expect(release).toHaveBeenCalledTimes(releasesBeforeHide + 1);
  expect(unsubscribe).toHaveBeenCalledTimes(detachesBeforeHide + 1);
});

test("missing or denied test receipts remain unknown beside successful HTTP evidence and preserve notes", async () => {
  const runtime = healthyClient();
  Object.assign(runtime.client, {
    readFile: vi.fn(async () => {
      throw new Error("/private/credential-token");
    }),
    createTerminal: vi.fn(),
    deleteFileEntry: vi.fn(),
    listTerminals: vi.fn(async () => ({ terminals: [] })),
  });
  const runId = "d".repeat(32);
  useTestEvidenceStore
    .getState()
    .started(scope, { runId, terminalId: "missing", path: `.lyre/review-evidence/${runId}.json` });
  const { container } = mount(propsFor(runtime.client));
  await page.getByTestId("review-packet-notes").fill("Keep these review notes");
  await page.getByTestId("review-packet-capture").click();
  await expect.poll(() => container.textContent).toContain("HTTP_OK");
  await expect.poll(() => container.textContent).toContain("PROJECT_TESTS_EVIDENCE_UNAVAILABLE");
  expect(container.textContent).toContain("Result not reported yet");
  expect(container.textContent).not.toContain("exit 0");
  expect(container.textContent).not.toContain("credential-token");
  expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
    "value",
    "Keep these review notes",
  );
});

let consoleSequence = 0;
function consoleFixture() {
  const id = ++consoleSequence;
  const targetScope: ReviewScope = {
    ...scope,
    serverId: `console-host-${id}`,
    workspaceId: `console-workspace-${id}`,
  };
  const guest = new EventTarget();
  const state = {
    presented: true,
    url: "http://localhost:5173",
    privateRemote: false,
    projectBound: true,
  };
  const collector = attachPreviewErrorEvidence(
    guest,
    { ...targetScope, browserId: `private-browser-${id}` },
    () => state,
    () => 1000,
  );
  consoleCollectors.push(collector);
  guest.dispatchEvent(
    Object.assign(new Event("console-message"), {
      level: 3,
      message:
        "TypeError: Cannot read properties of undefined sk-live-private-secret C:/private/credentials.env",
      line: 27,
      sourceId: "C:/private/credentials.env",
    }),
  );
  state.presented = false;
  collector.refresh();
  return { targetScope, state, collector, id };
}
for (const theme of ["light", "dark"])
  for (const width of [1280, 390]) {
    test(`actual console store capture draft and export ${theme} ${width}`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      await page.viewport(width, 844);
      const source = consoleFixture(),
        runtime = healthyClient();
      const { attachAgentNote } = await import("@/features/app-development/app-preview");
      const { useDraftStore } = await import("@/stores/draft-store");
      const { useWorkspaceLayoutStore } = await import("@/stores/workspace-layout-store");
      const { buildDraftStoreKey } = await import("@/stores/draft-keys");
      const { buildWorkspaceTabPersistenceKey } = await import("@/workspace-tabs/model");
      const draftId = `console-repair-${source.id}`;
      const draftKey = buildDraftStoreKey({
        serverId: source.targetScope.serverId,
        agentId: "",
        draftId,
      });
      const workspaceKey = buildWorkspaceTabPersistenceKey(source.targetScope)!;
      useWorkspaceLayoutStore
        .getState()
        .openTab({ workspaceKey, target: { kind: "draft", draftId }, intent: "reveal" });
      useDraftStore.getState().saveDraftInput({
        draftKey,
        draft: { text: "My existing unsent request", attachments: [] },
      });
      let active = true;
      const onRepair = vi.fn(async (text: string) => {
        await attachAgentNote({
          serverId: source.targetScope.serverId,
          workspaceId: source.targetScope.workspaceId,
          compact: width < 700,
          text,
          isActive: () => active,
          isTargetAllowed: (target) => target.kind === "draft" && target.draftId === draftId,
        });
      });
      const { container } = mount(
        propsFor(runtime.client, { scope: source.targetScope, onRepair }),
      );
      await page.getByTestId("review-packet-notes").fill("Preserve my review notes");
      await page.getByTestId("review-packet-capture").click();
      const evidence = page.getByTestId("review-preview-errors").element();
      await expect.poll(() => evidence.textContent).toContain("Paused at capture");
      expect(evidence.textContent).toContain("Details redacted");
      expect(evidence.textContent).toContain("line 27");
      expect(evidence.textContent).not.toMatch(/sk-live|credentials|private-browser/);
      evidence.scrollIntoView({ block: "center" });
      await page.getByTestId("review-preview-errors-draft").click();
      await expect
        .poll(() => useDraftStore.getState().getDraftInput(draftKey)?.text)
        .toContain("PREVIEW_CONSOLE_ERROR_OBSERVED");
      expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toContain(
        "My existing unsent request",
      );
      expect(useDraftStore.getState().getDraftInput(draftKey)?.text).toContain("unsent draft");
      expect(onRepair).toHaveBeenCalledOnce();
      await expect.poll(() => evidence.textContent).toContain("Added to your unsent draft");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.getByTestId("review-packet-surface").screenshot({
        path: `../../../../../../../output/review-result-ui-20261024/implementation/diagnostics/review-console-${theme}-${width}.png`,
      });
      await page.getByTestId("review-packet-export").click();
      await expect.poll(() => io.save.mock.calls.length).toBe(1);
      const archive = unzipSync(io.save.mock.calls[0]![0]);
      const json = strFromU8(archive["review.json"]!),
        md = strFromU8(archive["review.md"]!);
      expect(JSON.parse(json).previewErrors.sources[0].availability).toBe("paused");
      expect(md).toContain("Local preview console observations");
      expect(md).toContain("line 27");
      expect(json + md).not.toMatch(/sk-live|credentials|private-browser|console-host/);
      expect(page.getByTestId("review-packet-notes").element()).toHaveProperty(
        "value",
        "Preserve my review notes",
      );
      active = false;
    });
  }

test("console draft actions fence duplicate clicks and late hidden feedback", async () => {
  const source = consoleFixture(),
    runtime = healthyClient();
  let complete!: () => void;
  const onRepair = vi.fn(
    (_text: string) =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  );
  const initial = propsFor(runtime.client, { scope: source.targetScope, onRepair });
  const { container, render } = mount(initial);
  await page.getByTestId("review-packet-capture").click();
  await expect.element(page.getByTestId("review-preview-errors-draft")).toBeVisible();
  const button = page.getByTestId("review-preview-errors-draft").element() as HTMLElement;
  act(() => {
    button.click();
    button.click();
  });
  expect(onRepair).toHaveBeenCalledOnce();
  render({ ...initial, visible: false });
  await act(async () => {
    complete();
  });
  expect(container.textContent).not.toContain("Added to your unsent draft");
  render({ ...initial, scope: { ...source.targetScope, cwd: "/other-project" }, visible: true });
  await page.getByTestId("review-packet-capture").click();
  await expect
    .poll(() => container.textContent)
    .toContain("Capture unavailable for this workspace");
  expect(container.querySelector('[data-testid="review-preview-errors-draft"]')).toBeNull();
});

test("an unsupported collector is unavailable rather than paused or healthy", async () => {
  const targetScope = {
    ...scope,
    serverId: "console-unsupported",
    workspaceId: "console-unsupported-workspace",
  };
  const collector = attachPreviewErrorEvidence(
    new EventTarget(),
    { ...targetScope, browserId: "private-unsupported-browser" },
    () => ({
      presented: true,
      url: "https://public.example",
      privateRemote: true,
      projectBound: true,
    }),
  );
  consoleCollectors.push(collector);
  const runtime = healthyClient();
  const { container } = mount(
    propsFor(runtime.client, { scope: targetScope, onRepair: vi.fn(async () => undefined) }),
  );
  await page.getByTestId("review-packet-capture").click();
  const section = page.getByTestId("review-preview-errors").element();
  await expect.poll(() => section.textContent).toContain("Unavailable at capture");
  expect(section.textContent).not.toContain("Paused at capture");
  expect(section.textContent).toContain("No eligible console errors were observed");
  expect(section.textContent).toContain("not a health check");
  expect(container.querySelector('[data-testid="review-preview-errors-draft"]')).toBeNull();
});
