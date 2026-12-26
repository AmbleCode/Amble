import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { RetainedPanel } from "@/components/retained-panel";
import {
  ConnectedBuildView,
  createConnectedBuildModel,
  type ConnectedBuildPreviewInput,
} from "@/features/native-builds/connected-build";
import { NativePreviewScreen } from "./native-preview-screen";
import * as pairLinkIntake from "@/features/mobile-viewer/client-preview/pair-link-intake";
import {
  NativeConnectedBuildTools,
  type NativeConnectedBuildToolsInput,
  type NativeConnectedBuildToolsRuntime,
} from "./native-connected-build-tools";
import type { NativeArtifactExportUiClient } from "@/features/native-builds/native-artifact-export";
import type {
  NativeArtifactExportInspection,
  NativeArtifactExportReceipt,
} from "@getpaseo/protocol/native-artifact-export";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";
import type {
  ConnectedBuildAction,
  ConnectedBuildResult,
} from "@getpaseo/protocol/connected-build";
import { darkTheme as pageDarkTheme } from "@/styles/theme";

const source = { serverId: "windows", projectId: "source-project", workspaceId: "source" };
const ROOT_STYLE = { flex: 1 };
function initialMetrics(width: number) {
  return {
    frame: { x: 0, y: 0, width, height: 1000 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}
function renderNativePreview(input: ConnectedBuildPreviewInput) {
  return <NativePreviewScreen {...input} allowConnectedBuild={false} />;
}
function renderPublish() {
  return null;
}
function renderBuildTools(input: NativeConnectedBuildToolsInput) {
  return <NativeConnectedBuildTools {...input} />;
}
const fixture = vi.hoisted(() => ({
  compact: false,
  runtime: null as NativeConnectedBuildToolsRuntime | null,
  client: null as unknown,
  nativeControl: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => fixture.runtime,
  useHostMutations: () => ({}),
  useHosts: () => [],
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: (_id: string, feature: string) =>
    ["nativeBuildReadiness", "nativeArtifactExport", "fileDownloadTransport"].includes(feature),
  useHostFeatureAvailabilityMap: (hosts: string[]) => new Map(hosts.map((host) => [host, true])),
  useHostFeatureMap: (hosts: string[]) => new Map(hosts.map((host) => [host, false])),
}));
vi.mock("@/features/store-publishing/store-publish", () => ({ StorePublishSheet: () => null }));
vi.mock("@/stores/workspace-layout-store", () => ({
  DEFAULT_PANE_ID: "",
  canDismissPaneInLayout: () => null,
  collectAllPanes: () => null,
  collectAllTabs: () => null,
  createWorkspaceLayoutWithExplorerSidebar: () => null,
  findPaneById: () => null,
  findPaneContainingTab: () => null,
  selectExplorerSidebarPaneId: () => null,
  selectIsExplorerSidebarVisible: () => null,
  FOCUSED_PANE_PLACEMENT: "focused",
  useWorkspaceLayoutStore: { getState: () => ({ openTab: vi.fn(), focusTab: vi.fn() }) },
}));
vi.mock("./native-preview-toolbar", () => ({ NativePreviewToolbar: () => null }));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  canCapturePreviewViewport: () => null,
  capturePreviewViewport: () => null,
  closeActivePreview: () => null,
  createRemotePreviewSharing: () => null,
  getPreviewDiagnostics: () => null,
  openRemotePreview: () => null,
  presentWorkspacePreview: () => null,
  previewEnrollmentDiagnostic: () => null,
  subscribePreviewDiagnostics: () => null,
  subscribePreviewQuickAccessActions: () => null,
  subscribePreviewWorkspaceRequests: () => null,
  updatePreviewQuickAccess: () => null,
  // The pair-link intake is the real hook; only the bridges are replaced. It imports this
  // module back, so it is reached on call: loading it here would never finish.
  ...(await import("@/features/mobile-viewer/client-preview/phone-v1")),
  ...(await import("@/features/mobile-viewer/client-preview/invitation")),
  isOwnerPairingLink: (raw: string) => pairLinkIntake.isOwnerPairingLink(raw),
  usePairLinkIntake: (options: Parameters<typeof pairLinkIntake.usePairLinkIntake>[0]) =>
    pairLinkIntake.usePairLinkIntake(options),
  getNativeSimulatorBridge: () => undefined,
  getClientPreviewBridge: () => undefined,
  connectSimulatorBridge: vi.fn(),
  SimulatorView: () => null,
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useNavigation: () => ({
    addListener: () => () => undefined,
    setOptions: () => undefined,
    isFocused: () => true,
    goBack: () => undefined,
    navigate: () => undefined,
    dispatch: () => undefined,
    canGoBack: () => false,
    getState: () => undefined,
  }),
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useRouter: () => ({ push: vi.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useSegments: () => [],
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<Record<string, unknown>>();
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...actual,
    useUnistyles: () => ({ theme: darkTheme, rt: { breakpoint: fixture.compact ? "xs" : "lg" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...(actual.StyleSheet as object),
      create: (value: object | ((theme: typeof darkTheme) => object)) =>
        typeof value === "function" ? value(darkTheme) : value,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

test.each([320, 1200])(
  "connected source and native owners mount real doctor/export sheet and preserve results at %ipx",
  async (width) => {
    fixture.compact = width < 500;
    await page.viewport(width, 1000);
    const target = { serverId: "mac", projectId: "mac-project", workspaceId: "target" };
    let digest = "a".repeat(64);
    const sourceReceipt = () => ({
      version: 1 as const,
      source,
      target,
      transferId: "sync",
      digest,
      files: 0,
      totalBytes: 0,
      acknowledgedAt: "2026-10-24T12:00:00.000Z",
    });
    const nativeTarget = {
      id: "ios_app",
      platform: "ios" as const,
      label: "A long application name / iPhone Simulator on the connected Mac",
      variants: [],
      schemes: ["ExampleApp"],
    };
    fixture.nativeControl.mockReset();
    fixture.nativeControl.mockImplementation(async ({ action }: { action: { kind: string } }) =>
      action.kind === "inspect"
        ? {
            ok: true,
            inventory: {
              targets: [nativeTarget],
              requirements: [
                {
                  id: "xcode",
                  platform: "ios",
                  label: "Xcode and iOS Simulator",
                  status: "missing",
                  detail: "Finish Xcode setup on the selected Mac.",
                },
              ],
              setupRequired: true,
            },
          }
        : { ok: false, code: "NATIVE_TARGET_DENIED" },
    );
    const readinessInspect = vi.fn<NativeBuildReadinessClient["inspect"]>(async (input) => ({
      kind: "report",
      inspectionId: input.inspectionId,
      binding: input.binding,
      selectionRevision: "selection",
      checkedAt: "2026-10-24T12:00:00.000Z",
      status: "unavailable",
      requirements: [
        {
          id: "source",
          status: "ready",
          required: true,
          code: "NATIVE_BUILD_READINESS_CHECKED",
          recovery: null,
        },
        {
          id: "xcode",
          status: "missing",
          required: true,
          code: "NATIVE_BUILD_READINESS_MISSING",
          recovery: "show-mac-toolchain-setup",
        },
        {
          id: "storage",
          status: "unknown",
          required: true,
          code: "NATIVE_BUILD_READINESS_UNKNOWN",
          recovery: "check-build-storage",
        },
        {
          id: "signing",
          status: "not-required",
          required: false,
          code: "NATIVE_BUILD_READINESS_NOT_REQUIRED",
          recovery: null,
        },
      ],
    }));
    const selection = {
      selectionId: "selection",
      revision: "selection",
      nativeTargetId: nativeTarget.id,
      scheme: "ExampleApp",
      configuration: "Release" as const,
      profileRevision: null,
    };
    let reviewedReceipt = sourceReceipt();
    let completed: NativeArtifactExportReceipt | null = null;
    const exportRequest = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) => {
      if (action.kind === "inspect") {
        reviewedReceipt = action.sourceReceipt;
        const inspection: NativeArtifactExportInspection = {
          scope: { source, target, nativeTargetId: nativeTarget.id },
          intent: "ios-signed-export",
          sourceDigest: action.sourceReceipt.digest,
          selection,
          method: action.method,
          requirements: [
            {
              id: "signing",
              status: "unknown",
              code: "NATIVE_EXPORT_SIGNING_REQUIRED",
              recoveryId: "show-signing-setup",
            },
          ],
          reviewId: "review",
          planDigest: "b".repeat(64),
          expiresAt: "2099-10-24T12:00:00.000Z",
          canExport: true,
        };
        return { kind: "reviewed", inspection };
      }
      if (action.kind === "start") {
        completed = {
          version: 1,
          operationId: action.operationId,
          artifactId: "artifact",
          scope: { source, target, nativeTargetId: nativeTarget.id },
          source: {
            receipt: reviewedReceipt,
            evidenceKind: "reviewed-source-association",
            compiledSourceAttestation: false,
          },
          selection,
          exportMethod: "development",
          toolchain: { xcodeVersion: "27.0", buildVersion: "18A1", fastlaneVersion: "2.228.0" },
          signing: { verified: true },
          artifact: {
            fileName: "app.ipa",
            size: 3,
            sha256: "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
          },
          createdAt: "2026-10-24T12:00:00.000Z",
        };
        return {
          kind: "status",
          job: {
            operationId: action.operationId,
            state: "completed",
            code: null,
            receipt: completed,
          },
        };
      }
      if (action.kind === "status")
        return {
          kind: "status",
          job: {
            operationId: action.operationId,
            state: "completed",
            code: null,
            receipt: completed,
          },
        };
      if (action.kind === "prepare-download")
        return {
          kind: "download-ready",
          operationId: action.operationId,
          artifactId: action.artifactId,
          token: "token",
        };
      if (action.kind === "download") {
        if (action.command.action === "open")
          return {
            kind: "download",
            operationId: action.operationId,
            artifactId: action.artifactId,
            result: { status: "opened", transferId: "transfer", fileName: "app.ipa", size: 3 },
          };
        if (action.command.action === "close")
          return {
            kind: "download",
            operationId: action.operationId,
            artifactId: action.artifactId,
            result: { status: "closed" },
          };
        return {
          kind: "download",
          operationId: action.operationId,
          artifactId: action.artifactId,
          result: {
            status: "chunk",
            transferId: "transfer",
            offset: 0,
            data: "AQID",
            sha256: completed!.artifact.sha256,
          },
        };
      }
      throw new Error("unexpected action");
    });
    function client(serverId: string) {
      return {
        nativePreview: { control: fixture.nativeControl },
        getConnectionState: () => ({ status: "connected" }),
        getLastServerInfoMessage: () => ({
          serverId,
          platform: serverId === "mac" ? "macos" : "windows",
          permissions: ["workspace.read", "workspace.write", "publish.manage"],
          features: {
            connectedBuild: true,
            nativeBuildReadiness: true,
            nativeArtifactExport: true,
            fileDownloadTransport: true,
            publishAllowed: true,
            appActionPolicy: true,
          },
        }),
        nativeBuildReadiness: {
          inspect: readinessInspect,
          cancel: async (input: { inspectionId: string }) => ({
            kind: "cancelled" as const,
            inspectionId: input.inspectionId,
          }),
        },
        nativeArtifactExport: { request: exportRequest },
      };
    }
    const clients = { mac: client("mac"), windows: client("windows") };
    fixture.client = clients.mac;
    fixture.runtime = {
      getClient: (id) => clients[id as keyof typeof clients] ?? null,
      getSnapshot: () => ({
        clientGeneration: 1,
        activeConnectionId: "connection",
        connectionEpoch: 1,
      }),
      getHosts: () => [{ serverId: "mac", label: "A connected development Mac with a long name" }],
      subscribe: () => () => {},
    };
    const syncRequest = vi.fn(
      async ({ action }: { action: ConnectedBuildAction }): Promise<ConnectedBuildResult> => {
        if (action.kind === "capture")
          return {
            kind: "captured",
            snapshotId: "snapshot",
            manifest: { version: 1, source, target, files: [], totalBytes: 0 },
            digest,
            exclusions: { localPaths: 0, privatePaths: 0, blockedSourcePaths: 0 },
            modePolicy: "posix",
            expiresAt: "2099-10-24T12:00:00.000Z",
          };
        if (action.kind === "review")
          return {
            kind: "reviewed",
            transferId: "sync",
            needed: [],
            conflicts: [],
            removed: [],
            expiresAt: "2099-10-24T12:00:00.000Z",
          };
        if (action.kind === "verify") return { kind: "verified", snapshotId: "snapshot", digest };
        if (action.kind === "verify-target")
          return { kind: "target-verified", receipt: sourceReceipt() };
        if (action.kind === "commit") return { kind: "committed", receipt: sourceReceipt() };
        return { kind: "cancelled" };
      },
    );
    const model = createConnectedBuildModel({
      source,
      computers: () => [{ serverId: "mac", label: "Selected Mac" }],
      destinations: async () => [
        {
          ...target,
          cwd: "/approved/project",
          label: "Long project name / Native development workspace",
        },
      ],
      connection: () => ({ identity: "connection", request: syncRequest }),
    });
    const save = vi.fn(async (request: unknown) =>
      (request as { action: string }).action === "prepare" ? "saved-file" : undefined,
    );
    const previousBridge = Object.getOwnPropertyDescriptor(window, "paseoDesktop");
    Object.defineProperty(window, "paseoDesktop", {
      configurable: true,
      value: { fileDownloads: save },
    });
    const container = document.createElement("div");
    container.style.cssText = `width:100%;height:1000px;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;background:${pageDarkTheme.colors.surface0}`;
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const metrics = initialMetrics(width);
    const render = (active: boolean) =>
      root.render(
        <GestureHandlerRootView style={ROOT_STYLE}>
          <SafeAreaProvider initialMetrics={metrics}>
            <BottomSheetModalProvider>
              <RetainedPanel active={active}>
                <ConnectedBuildView
                  model={model}
                  source={source}
                  renderPreview={renderNativePreview}
                  renderPublish={renderPublish}
                  renderBuildTools={renderBuildTools}
                />
              </RetainedPanel>
            </BottomSheetModalProvider>
          </SafeAreaProvider>
        </GestureHandlerRootView>,
      );
    try {
      await act(async () => {
        await model.selectComputer("mac");
        model.selectDestination("target");
        await model.sync();
        root.render(null);
        render(true);
      });
      await expect
        .element(page.getByRole("button", { name: "Check readiness", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Start native preview", exact: true }))
        .toBeDisabled();
      await page.getByRole("button", { name: "Check readiness", exact: true }).click();
      await expect
        .element(
          page.getByText("Some prerequisites could not be verified. Review the unknown items.", {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(readinessInspect).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: "target" }),
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await page.screenshot({
        path: `../../../../../../../output/capmac-development-workflows/readiness/connected-tools-dark-${width}-doctor.png`,
      });
      const tools = container.querySelector('[data-testid="native-connected-build-tools"]');
      expect(tools).not.toBeNull();
      await page.getByRole("button", { name: "Export signed IPA", exact: true }).click();
      await page.getByRole("button", { name: "Review export", exact: true }).click();
      await expect.element(page.getByText("unknown", { exact: true })).toBeVisible();
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await page.screenshot({
        path: `../../../../../../../output/capmac-development-workflows/readiness/connected-tools-dark-${width}-export.png`,
      });
      await page.getByRole("button", { name: "Export IPA", exact: true }).click();
      await expect
        .element(page.getByText("Signed IPA ready to download.", { exact: true }))
        .toBeVisible();
      digest = "d".repeat(64);
      await act(async () => {
        await model.sync();
      });
      expect(container.querySelector('[data-testid="native-connected-build-tools"]')).toBe(tools);
      await expect
        .element(page.getByRole("button", { name: "Download IPA", exact: true }))
        .toBeVisible();
      await page.getByRole("button", { name: "Download IPA", exact: true }).click();
      await expect
        .element(page.getByText("IPA saved on this computer.", { exact: true }))
        .toBeVisible();
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ action: "finish", id: "saved-file", size: 3 }),
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await act(async () => render(false));
      await expect
        .poll(() => document.querySelector('[data-testid="native-artifact-export"]'))
        .toBeNull();
    } finally {
      await act(async () => root.unmount());
      model.close();
      container.remove();
      fixture.runtime = null;
      fixture.client = null;
      if (previousBridge) Object.defineProperty(window, "paseoDesktop", previousBridge);
      else delete window.paseoDesktop;
    }
  },
);
