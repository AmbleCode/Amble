/**
 * Composition of the private app-preview host: the preview host, per-client instances, the
 * preview network settings and the viewer-app catalogue that Paired Devices manages.
 *
 * Not composed here yet (each is optional on the host): the rendered/native media engines,
 * local publish builds and the IDE stream source. The host advertises only what is composed.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import type { Logger } from "pino";
import type { Server } from "node:http";
import {
  mountStudioLocalPreview,
  StudioLocalPreviewAuthorities,
} from "../features/mobile-viewer/studio-local-preview/index.js";
import {
  LOCAL_PREVIEW_PATH,
  mountLocalPreview,
  mountRtcPreview,
  RTC_PREVIEW_PATH,
  type PreviewRtcSessions,
} from "../features/mobile-viewer/client-preview/index.js";
import {
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
} from "@getpaseo/protocol/studio-local-preview";
import { Router } from "express";
import { DEFAULT_PREVIEW_IDLE_SETTINGS } from "@getpaseo/protocol/preview-idle";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import {
  PreviewInstanceManager,
  PreviewLanSettings,
  PrivatePreviewHost,
  createPreviewAccessManagement,
  createPreviewOwnerRoutes,
  createSharedContentPreviewAdapters,
  SharedContentItems,
  createViewerAppControl,
  previewClientKey,
  buildApprovalPreviewOffer,
  buildCurrentPreviewOffer,
  createPreviewInstanceAdapters,
  selectViewerApps,
  viewerScriptChoices,
  type PreviewInstanceTarget,
  type PreviewRuntime,
  type PreviewTarget,
  type SharedContentAddons,
} from "../features/mobile-viewer/client-preview/index.js";
import {
  createPreviewIdleCallbacks,
  type SharedAppIdle,
} from "../features/preview-lifecycle/app-idle/index.js";
import {
  NativeMediaEngineBridge,
  NativeMediaSessions,
  LOCAL_NATIVE_PREVIEW_PATH,
  mountLocalNativePreview,
  androidCommandLineToolsManifest,
  createNativeViewerAuthorization,
  createNativeWorkspaceHost,
  createOwnerNativePreviewAuthority,
  createSystemAndroidManagedSetup,
  createSystemNativePreviewDriver,
} from "../features/app-development/native-app-preview/index.js";
import {
  createFlutterBuildStorage,
  createFlutterStorageEnvironment,
  createNativeDevelopmentHost,
} from "../features/native-builds/native-development-workflows/index.js";
import { createConnectedBuildService } from "../features/native-builds/connected-build/index.js";
import { createFileObserver } from "./file-observer/index.js";
import {
  ClientAdmission,
  type PairingSnapshot,
} from "../features/pairing/client-identity/index.js";
import { TIER_LIMITS, clientLimitError } from "../features/account-billing/entitlements/index.js";
import type {
  OwnerLanSettings,
  RemoteOwnerAdmission,
} from "../features/remote-routes/remote-access/index.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import type { DaemonConfigStore } from "./daemon-config-store.js";
import type { ServiceProxySubsystem } from "./service-proxy.js";
import { readAmbleConfigForProjection } from "./script-status-projection.js";
import type { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { deriveProjectServiceSlug, deriveProjectSlug } from "./workspace-git-metadata.js";
import type { WorkspaceGitServiceImpl } from "./workspace-git-service.js";
import type { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import type {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "./workspace-registry.js";
import type { WorkspaceScriptsService } from "./session/workspace-scripts/workspace-scripts-service.js";

export interface PreviewCompositionDeps {
  paseoHome: string;
  serverId: string;
  daemonPublicKeyB64: string;
  logger: Logger;
  pairings: PairingSnapshot;
  remoteOwner: Pick<RemoteOwnerAdmission, "access">;
  /** The operating system firewall would stop a LAN listener. */
  lanBlocked?(): boolean;
  ownerLanSettings: Pick<OwnerLanSettings, "selection"> &
    Partial<Pick<OwnerLanSettings, "nearbyInterfaces">>;
  daemonConfigStore: Pick<
    DaemonConfigStore,
    "getPreviewLan" | "savePreviewLan" | "get" | "onChange"
  >;
  workspaceRegistry: Pick<
    FileBackedWorkspaceRegistry,
    "get" | "listActive" | "subscribeToMutations"
  >;
  projectRegistry: Pick<FileBackedProjectRegistry, "get" | "subscribeToMutations">;
  workspaceGitService: Pick<WorkspaceGitServiceImpl, "getSnapshot">;
  scriptRuntimeStore: WorkspaceScriptRuntimeStore;
  projectConfigStore: Pick<ProjectConfigStore, "readForProjection">;
  serviceProxy: ServiceProxySubsystem;
  terminalManager: TerminalManager;
  scripts: Pick<WorkspaceScriptsService, "isConfiguredService" | "launch" | "list">;
  /** Add-ons that may offer finished items for watch-only sharing. */
  sharedContentAddons?: Pick<SharedContentAddons, "isRunning" | "list" | "onChange">;
  sharedContentHostName?: () => string | undefined;
  /** Idle stop for shared workspace services; per-viewer instances follow the same settings. */
  appIdle?: SharedAppIdle;
  /** Relay and direct routes the next invitation may carry. */
  offerRoute: () => {
    direct?: Extract<PreviewOffer, { version: 2 }>["direct"];
    relayAllowed: boolean;
    relayControlReady: boolean;
    relayEndpoint: string;
    relayUseTls: boolean;
    webAccessEnabled: boolean;
  };
  /** Configured stream sources an app-only share may point at. */
  streamSources?: () => Promise<Array<{ id: string; displayLabel?: string }>>;
  /** Called when paid access changes so gated providers and `server_info` refresh. */
  onEntitlementChanged?: () => void;
  /** Claims `lyre.stream.*` frames on the authenticated preview socket (remote desktop relay). */
  admitExternal?: ConstructorParameters<typeof PrivatePreviewHost>[0]["admitExternal"];
  /** Shared account time meter for relayed previews; see `features/remote-routes/remote-access-time`. */
  remoteAccessTime?: ConstructorParameters<typeof PrivatePreviewHost>[0]["remoteAccessTime"];
  /**
   * COMPAT(previewOverlayDirect): the live owner-overlay direct preview endpoint. Present only
   * while the overlay listener is up; offered only to clients that request `overlayDirect`.
   */
  overlayDirect?: () => Extract<PreviewOffer, { version: 2 }>["direct"] | undefined;
  /** The live owner-LAN direct preview endpoint; the first candidate in the owner offer. */
  lanDirect?: () => Extract<PreviewOffer, { version: 2 }>["direct"] | undefined;
  /** True while the owner-LAN direct preview listener is live. */
  lanAvailable?: () => boolean;
}

export interface NativeMediaAttachment {
  rtc: ConstructorParameters<typeof NativeMediaSessions>[0]["rtc"];
  relayAllowed?: () => boolean;
  getTurnServers?: () => Promise<unknown>;
  reserveRelayClient?: (principalId: string) => () => void;
}

/** Upgrade paths `mountLocalPreviews` answers; the `/ws` listener must leave them alone. */
export const LOCAL_PREVIEW_UPGRADE_PATHS: readonly string[] = [
  LOCAL_PREVIEW_PATH,
  RTC_PREVIEW_PATH,
  STUDIO_LOCAL_AUTHORITY_PATH,
  STUDIO_LOCAL_CHANNEL_PATH,
  LOCAL_NATIVE_PREVIEW_PATH,
];

export interface PreviewComposition {
  privatePreview: PrivatePreviewHost;
  nativePreviews: ReturnType<typeof createNativeWorkspaceHost>;
  nativeDevelopment: ReturnType<typeof createNativeDevelopmentHost>;
  connectedBuild: ReturnType<typeof createConnectedBuildService>;
  ownerNativePreviews: ReturnType<typeof createOwnerNativePreviewAuthority>;
  /** Native preview tools read build status through this port. */
  nativeBuildStatus: {
    read: ReturnType<typeof createNativeWorkspaceHost>["readBuildStatus"];
  };
  /** Binds native media once the browser RTC sessions exist. Media stays disabled. */
  attachNativeMedia(attachment: NativeMediaAttachment): NativeMediaSessions;
  /** Native targets Paired Devices can grant. */
  /** Slot accounting for preview clients, keyed by proven installation identity. */
  reserveClient(principalId: string): () => void;
  /** The wire-level preview-access management (`preview.access.*`). */
  accessManagement: ReturnType<typeof createPreviewAccessManagement>;
  /** Owner routes for `/api/client-preview`. */
  ownerRoutes: Router;
  /** The app viewers see, for sessions (`preview.viewer-app.*`). */
  viewerApps: ReturnType<typeof createViewerAppControl>;
  /**
   * Mounts the local-IPC preview endpoints (private, RTC, Studio and native) on a server.
   * Each admits only the OS socket with this host's identity. Returns one disposer.
   */
  mountLocalPreviews(server: Server, local: { rtc: PreviewRtcSessions }): () => void;
  nativeTargets: () => Promise<ReturnType<ReturnType<typeof createNativeWorkspaceHost>["targets"]>>;
  previewLanSettings: PreviewLanSettings;
  /** COMPAT(previewOverlayDirect): true while an owner-overlay direct preview listener is live. */
  previewOverlayAvailable(): boolean;
  currentPreviewOffer(options?: { overlayDirect?: boolean }): PreviewOffer;
  approvalPreviewOffer(): PreviewOffer;
  listViewerAppTargets(
    includeBuildVersions?: boolean,
    selectedWorkspaceId?: string,
  ): Promise<Array<{ workspaceId: string; scriptName: string; title: string }>>;
  /** Revocation hooks for `RemoteOwnerAdmission`'s previewManagement argument. */
  previewManagement: {
    list: PrivatePreviewHost["access"]["list"];
    revoke: PrivatePreviewHost["access"]["revoke"];
    onRevocation: PrivatePreviewHost["access"]["onRevocation"];
  };
  dispose(): Promise<void>;
}

/** Resolves a workspace/script to a per-client instance target, or null when it shares a backend. */
function createPerClientTargetResolver(
  deps: Pick<
    PreviewCompositionDeps,
    | "workspaceRegistry"
    | "projectRegistry"
    | "workspaceGitService"
    | "projectConfigStore"
    | "logger"
  >,
): (target: { workspaceId: string; scriptName: string }) => Promise<PreviewInstanceTarget | null> {
  return async (target) => {
    const workspace = await deps.workspaceRegistry.get(target.workspaceId);
    if (!workspace || workspace.archivedAt) return null;
    const projectConfig = await readAmbleConfigForProjection({
      workspaceDirectory: workspace.cwd,
      logger: deps.logger,
      projectConfigStore: deps.projectConfigStore,
    });
    if (projectConfig?.preview?.backendMode !== "per-client") return null;
    const project = workspace.projectId
      ? await deps.projectRegistry.get(workspace.projectId)
      : null;
    const snapshot = await deps.workspaceGitService.getSnapshot(workspace.cwd).catch(() => null);
    return {
      workspaceId: target.workspaceId,
      scriptName: target.scriptName,
      repoRoot: workspace.cwd,
      projectSlug: project ? deriveProjectServiceSlug(project) : deriveProjectSlug(workspace.cwd),
      branchName: snapshot?.git.currentBranch ?? workspace.branch ?? null,
    };
  };
}

/** The one shared workspace service runtime, or null when it is not live. */
function resolveSharedPreviewRuntime(
  deps: Pick<PreviewCompositionDeps, "scriptRuntimeStore" | "serviceProxy" | "terminalManager">,
  target: PreviewTarget,
): PreviewRuntime | null {
  const runtime = deps.scriptRuntimeStore.get(target);
  if (
    runtime?.type !== "service" ||
    runtime.lifecycle !== "running" ||
    !deps.terminalManager.getTerminal(runtime.terminalId)
  ) {
    return null;
  }
  const route = deps.serviceProxy
    .getWorkspaceHealthTargets(target.workspaceId)
    .find((entry) => entry.scriptName === target.scriptName);
  return route ? { port: route.port, runtimeId: runtime.terminalId } : null;
}

function createSharedContentItems(
  deps: Pick<
    PreviewCompositionDeps,
    "paseoHome" | "workspaceRegistry" | "projectRegistry" | "sharedContentHostName"
  >,
  addons: NonNullable<PreviewCompositionDeps["sharedContentAddons"]>,
): SharedContentItems {
  return new SharedContentItems({
    home: deps.paseoHome,
    hostName: deps.sharedContentHostName,
    projectIdFor: async (workspaceId) => {
      const workspace = await deps.workspaceRegistry.get(workspaceId);
      if (!workspace?.projectId || workspace.archivedAt || workspace.untrustedSource) return null;
      const project = await deps.projectRegistry.get(workspace.projectId);
      return project && !project.archivedAt ? workspace.projectId : null;
    },
    addons: {
      isRunning: (addonId) => addons.isRunning(addonId),
      list: (addonId, scope) => addons.list(addonId, scope),
      dataDirectory: (addonId) => path.join(deps.paseoHome, "plugin-data", addonId),
      onChange: (listener) => {
        const disposers = [
          addons.onChange(listener),
          deps.workspaceRegistry.subscribeToMutations?.(listener),
          deps.projectRegistry.subscribeToMutations?.(listener),
        ];
        return () => {
          for (const dispose of disposers) dispose?.();
        };
      },
    },
  });
}

/** Turning an item off ends its viewers at once; revoking the last viewer stops serving it. */
function connectSharedContent(host: PrivatePreviewHost, items: SharedContentItems): void {
  items.onUnavailable((target) => {
    host.access.cancel(target);
    host.targetChanged(target, true);
  });
  host.access.onRevocation(() =>
    items.prune(
      (target) => host.access.grantIdsFor(target).length > 0 || host.access.hasInvitation(target),
    ),
  );
}

/** Workspace services (shared or per viewer), with shared items routed to their own server. */
function previewSources(
  deps: Pick<
    PreviewCompositionDeps,
    "scripts" | "appIdle" | "scriptRuntimeStore" | "serviceProxy" | "terminalManager" | "logger"
  >,
  previewInstances: PreviewInstanceManager,
  resolvePerClientTarget: ReturnType<typeof createPerClientTargetResolver>,
  sharedContent: SharedContentItems | undefined,
) {
  const development: Parameters<typeof createSharedContentPreviewAdapters>[1] = {
    isConfiguredService: (target) => deps.scripts.isConfiguredService(target),
    ...(deps.appIdle
      ? createPreviewIdleCallbacks({
          registry: deps.appIdle.registry,
          runtimes: deps.scriptRuntimeStore,
          instances: previewInstances,
          isPerClient: async (target) => (await resolvePerClientTarget(target)) !== null,
        })
      : {}),
    resolve: (principalId, target) =>
      previewInstances.get(principalId, target) ?? resolveSharedPreviewRuntime(deps, target),
    launch: async (principalId, target) => {
      if (!(await deps.scripts.isConfiguredService(target)))
        throw new Error("PREVIEW_ACCESS_DENIED");
      const instanceTarget = await resolvePerClientTarget(target);
      if (instanceTarget) {
        await previewInstances.open({ principalId, target: instanceTarget });
        return undefined;
      }
      return deps.scripts.launch({ ...target, requireService: true });
    },
    onLeaseRevoked: (principalId, target, remaining) => {
      // Stop a per-client instance only when its last viewer has gone.
      if (remaining !== 0) return;
      void previewInstances
        .close(principalId, target)
        .catch(() =>
          deps.logger.warn({ code: "PREVIEW_STOP_FAILED", target }, "Per-client app stop failed"),
        );
    },
  };
  return sharedContent
    ? createSharedContentPreviewAdapters(sharedContent, development)
    : development;
}

export function createPreviewComposition(deps: PreviewCompositionDeps): PreviewComposition {
  const previewInstances = new PreviewInstanceManager(
    {
      ...createPreviewInstanceAdapters({
        terminalManager: deps.terminalManager,
        logger: deps.logger,
      }),
      idleSettings: () => deps.daemonConfigStore.get().previewIdle ?? DEFAULT_PREVIEW_IDLE_SETTINGS,
      inactivityRoute: (target, runtimeId) =>
        privatePreviewRef?.inactivityRoute(target, runtimeId) ?? "unknown",
      retired: (target) => privatePreviewRef?.runtimeChanged(target),
    },
    // The lease/identity capacity bounds the number of viewers; this bounds one viewer's apps.
    { maxInstancesPerPrincipal: () => 5 },
  );
  const resolvePerClientTarget = createPerClientTargetResolver(deps);

  // Native app previews. The owner/developer grant surface is read on every admission and frame.
  const ownerNativePreviews = createOwnerNativePreviewAuthority(deps.pairings);
  const nativeFiles = createFileObserver();
  const nativeToolsHost = { platform: process.platform, architecture: process.arch };
  const nativeRoot = path.join(deps.paseoHome, "native-preview");
  const nativeAndroidSetup = androidCommandLineToolsManifest(nativeToolsHost)
    ? createSystemAndroidManagedSetup({
        managedRoot: path.join(nativeRoot, "android-v1", "tools-v1"),
        host: nativeToolsHost,
      })
    : undefined;
  const flutterStorageDirectory = path.join(nativeRoot, "flutter-builds-v1");
  const flutterStorageEnvironment = createFlutterStorageEnvironment({
    directory: flutterStorageDirectory,
    environment: process.env,
  });
  const nativeDriver = createSystemNativePreviewDriver({
    managedRoot: nativeRoot,
    controlsSimulator: () => deps.daemonConfigStore.get().previewSimulatorControl !== false,
    environment: process.env,
    prepareFlutterBuildStorage: createFlutterBuildStorage({
      directory: flutterStorageDirectory,
      environment: process.env,
    }),
    inspectFlutterBuildStorage: (input) =>
      flutterStorageEnvironment({
        workspace: { root: input.root, revision: "native-preview-storage" },
        signal: input.signal,
        current: input.authorize,
        authorize: async () => input.authorize(),
      }),
    commandLineToolsRoot: async () =>
      nativeAndroidSetup && (await nativeAndroidSetup.inspect()).status === "installed"
        ? nativeAndroidSetup.installationRoot()
        : undefined,
    managedAndroidSdkRoot: () =>
      nativeAndroidSetup?.managedSdkRoot?.() ?? Promise.resolve(undefined),
    managedJavaHome: () => nativeAndroidSetup?.managedJavaHome?.() ?? Promise.resolve(undefined),
  });
  let privatePreviewRef: PrivatePreviewHost | undefined;
  const nativePreviews = createNativeWorkspaceHost({
    logger: deps.logger,
    idleSettings: () => deps.daemonConfigStore.get().previewIdle ?? DEFAULT_PREVIEW_IDLE_SETTINGS,
    fileObserver: nativeFiles,
    projects: deps.projectRegistry,
    workspaces: deps.workspaceRegistry,
    setup: nativeAndroidSetup,
    driver: nativeDriver,
    authorizeViewer: createNativeViewerAuthorization({
      // Owners are admitted by their live pairing record; other host pairings need a grant (ADR-0038).
      ownerNativeGrant: (id, scope) => ownerNativePreviews.allows(id, scope),
      allowsNative: (...args) => privatePreviewRef?.access.allowsNative(...args) ?? false,
    }),
  });
  const resolveNativeWorkspace = async (workspaceId: string) => {
    const workspace = await deps.workspaceRegistry.get(workspaceId);
    if (!workspace?.projectId || workspace.archivedAt || workspace.untrustedSource) return null;
    const project = await deps.projectRegistry.get(workspace.projectId);
    if (!project || project.archivedAt) return null;
    const revision = createHash("sha256")
      .update(
        JSON.stringify([
          workspace.workspaceId,
          workspace.projectId,
          workspace.cwd,
          workspace.createdAt,
          project.rootPath,
          project.createdAt,
        ]),
      )
      .digest("hex");
    return { workspaceId, projectId: workspace.projectId, root: workspace.cwd, revision };
  };
  const connectedBuild = createConnectedBuildService({
    serverId: deps.serverId,
    directory: path.join(deps.paseoHome, "connected-build-v1"),
    fileObserver: nativeFiles,
    subscribeScopeChanges: (listener) => {
      const workspaces = deps.workspaceRegistry.subscribeToMutations?.(listener);
      const projects = deps.projectRegistry.subscribeToMutations?.(listener);
      return () => {
        workspaces?.();
        projects?.();
      };
    },
    acquireMutation: (workspaceId, signal, options) =>
      nativePreviews.acquireSourceMutation(workspaceId, signal, options),
    resolveWorkspace: resolveNativeWorkspace,
  });
  const nativeDevelopment = createNativeDevelopmentHost({
    serverId: deps.serverId,
    directory: path.join(deps.paseoHome, "native-exports-v1"),
    environment: process.env,
    resolveWorkspace: resolveNativeWorkspace,
    inspectTarget: (input) => nativePreviews.inspectBuildTarget(input),
    inspectInventory: (input) => nativeDriver.inspect(input),
    verifyReceipt: (input, authority) => connectedBuild.verifyTargetReceipt(input, authority),
    acquireMutation: (workspaceId, signal) =>
      nativePreviews.acquireSourceMutation(workspaceId, signal),
    inspectFlutterEnvironment: flutterStorageEnvironment,
  });
  const unsubscribePreviewIdle = deps.daemonConfigStore.onChange(() => {
    deps.appIdle?.registry.reconcileAll();
    previewInstances.reconcileAll();
    nativePreviews.reconcileIdle();
  });
  const nativeMediaEngine = new NativeMediaEngineBridge();
  let nativeMediaSessions: NativeMediaSessions | null = null;

  const sharedContent = deps.sharedContentAddons
    ? createSharedContentItems(deps, deps.sharedContentAddons)
    : undefined;
  const studioLocalAuthorities = new StudioLocalPreviewAuthorities();
  const privatePreview = new PrivatePreviewHost({
    studioLocal: {
      authenticate: (credential, target) => studioLocalAuthorities.authenticate(credential, target),
      allows: (principalId, target) => studioLocalAuthorities.allows(principalId, target),
    },
    native: nativePreviews.channel,
    nativeVideo: () => nativeMediaSessions,
    home: deps.paseoHome,
    pairings: deps.pairings,
    serverId: deps.serverId,
    onEntitlementChanged: deps.onEntitlementChanged,
    admitExternal: deps.admitExternal,
    ...(deps.remoteAccessTime ? { remoteAccessTime: deps.remoteAccessTime } : {}),
    // Without this the host never marks a lease renewable, and every preview ends after 5 minutes.
    idleSettings: () => deps.daemonConfigStore.get().previewIdle ?? DEFAULT_PREVIEW_IDLE_SETTINGS,
    ...previewSources(deps, previewInstances, resolvePerClientTarget, sharedContent),
    remote: {
      authenticate: async (credential, target) => {
        const principal = deps.remoteOwner.access.authenticate(credential);
        if (
          !principal.permissions.includes("workspace.read") ||
          !principal.permissions.includes("workspace.write")
        )
          throw new Error("PREVIEW_ACCESS_DENIED");
        const workspace = await deps.workspaceRegistry.get(target.workspaceId);
        if (!workspace || workspace.archivedAt) throw new Error("PREVIEW_ACCESS_DENIED");
        deps.remoteOwner.access.requirePrincipal(principal.principalId);
        return principal.principalId;
      },
      isActive: (principalId) => {
        try {
          const principal = deps.remoteOwner.access.requirePrincipal(principalId);
          return (
            principal.permissions.includes("workspace.read") &&
            principal.permissions.includes("workspace.write")
          );
        } catch {
          return false;
        }
      },
      isOwnerDevice: (principalId) => {
        try {
          const principal = deps.remoteOwner.access.requirePrincipal(principalId);
          return (
            !principal.developer &&
            !principal.viewer &&
            principal.permissions.includes("daemon.manage")
          );
        } catch {
          return false;
        }
      },
    },
  });

  privatePreviewRef = privatePreview;
  if (sharedContent) connectSharedContent(privatePreview, sharedContent);
  const unsubscribeRuntimes = deps.scriptRuntimeStore.onChanged((target) =>
    privatePreview.runtimeChanged(target),
  );
  deps.appIdle?.useViewerRoute((target, runtimeId) =>
    privatePreview.inactivityRoute(target, runtimeId),
  );
  // The capacity cap comes from the verified tier, so an absent lease resolves to Free.
  const clientLimits = () => privatePreview.entitlement.limits() ?? TIER_LIMITS.free;
  const clientAdmission = new ClientAdmission(
    () => deps.pairings.read(),
    () => clientLimits().activeClients,
    () => clientLimitError(clientLimits().id, clientLimits().activeClients),
  );
  const reserveClient = (principalId: string) => {
    const key = previewClientKey(principalId);
    return clientAdmission.reserve(key.family, key.grantId);
  };

  const previewLanSettings = new PreviewLanSettings({
    read: () => deps.daemonConfigStore.getPreviewLan(),
    ownerLanSelection: () => deps.ownerLanSettings.selection(),
    blocked: () => deps.lanBlocked?.() === true,
    // Nearby app viewing also never uses an adapter the Owner named as their VPN (ADR-0323).
    ...(deps.ownerLanSettings.nearbyInterfaces
      ? { interfaces: () => deps.ownerLanSettings.nearbyInterfaces!() }
      : {}),
    save: (selection) => deps.daemonConfigStore.savePreviewLan(selection),
    environment: process.env,
    // The owner-LAN direct preview listener is composed at startup; its live state decides
    // whether the configured LAN route is reachable.
    available: () => deps.lanAvailable?.() === true,
    withdraw: async () => {
      privatePreview.revokeDirectSessions();
    },
  });

  const offerInput = () => {
    const route = deps.offerRoute();
    return {
      serverId: deps.serverId,
      daemonPublicKeyB64: deps.daemonPublicKeyB64,
      direct: route.direct,
      relayAllowed: route.relayAllowed,
      relayControlReady: route.relayControlReady,
      relayEndpoint: route.relayEndpoint,
      relayUseTls: route.relayUseTls,
    };
  };
  // COMPAT(previewOverlayDirect): the owner offer carries LAN first, then the overlay candidate
  // (only for a client that asks), then the relay. Older clients never request the overlay and
  // keep the same LAN/relay candidates they already understand.
  const currentPreviewOffer = (options?: { overlayDirect?: boolean }): PreviewOffer => {
    const input = offerInput();
    const direct = deps.lanDirect?.() ?? input.direct;
    const overlay = options?.overlayDirect ? deps.overlayDirect?.() : undefined;
    return buildCurrentPreviewOffer({
      ...input,
      ...(direct ? { direct } : {}),
      ...(overlay ? { overlay } : {}),
    });
  };
  const previewOverlayAvailable = () => deps.overlayDirect?.() !== undefined;

  async function listViewerAppTargets(includeBuildVersions = false, selectedWorkspaceId?: string) {
    const targets = [];
    for (const workspace of await deps.workspaceRegistry.listActive()) {
      if (selectedWorkspaceId && workspace.workspaceId !== selectedWorkspaceId) continue;
      const project = workspace.projectId
        ? await deps.projectRegistry.get(workspace.projectId)
        : null;
      targets.push({
        projectId: workspace.projectId,
        workspaceId: workspace.workspaceId,
        kind: workspace.kind,
        title:
          project?.customName ?? project?.displayName ?? workspace.title ?? workspace.displayName,
        scripts: await deps.scripts.list(workspace.workspaceId),
      });
    }
    const choices = viewerScriptChoices(targets);
    if (includeBuildVersions) return choices;
    const result = selectViewerApps(targets, []);
    // Keep invitation resolution exact, including an explicitly selected service.
    for (const selected of privatePreview.viewerApps.list()) {
      const target = choices.find(
        (choice) =>
          choice.workspaceId === selected.workspaceId && choice.scriptName === selected.scriptName,
      );
      if (
        target &&
        !result.some(
          (choice) =>
            choice.workspaceId === target.workspaceId && choice.scriptName === target.scriptName,
        )
      )
        result.push({
          workspaceId: target.workspaceId,
          scriptName: target.scriptName,
          title: target.title,
        });
    }
    return result;
  }

  const viewerAppAvailable = (target: { workspaceId: string; scriptName: string }) =>
    deps.scripts.isConfiguredService(target);
  const viewerApps = createViewerAppControl({
    host: privatePreview,
    targets: listViewerAppTargets,
    available: viewerAppAvailable,
    prepare: async () => {},
  });
  const streamSources = deps.streamSources ?? (async () => []);
  const nativeTargets = async () => nativePreviews.targets();
  const accessManagement = createPreviewAccessManagement({
    host: privatePreview,
    targets: listViewerAppTargets,
    available: viewerAppAvailable,
    nativeTargets,
    streamSources,
    ...(sharedContent ? { sharedContent } : {}),
    offer: () =>
      buildApprovalPreviewOffer({
        ...offerInput(),
        webAccessEnabled: deps.offerRoute().webAccessEnabled,
      }),
  });
  const ownerRoutes = createPreviewOwnerRoutes({
    host: privatePreview,
    nativeTargets,
    lan: previewLanSettings,
    targets: listViewerAppTargets,
    viewerApps,
    available: viewerAppAvailable,
    streamSources,
    // The same live authority the viewer path consults, so a grant set here is enforced next frame.
    ownerNativeGrants: {
      assign: (id, scopes) => ownerNativePreviews.assign(id, scopes),
      revoke: (id) => ownerNativePreviews.revoke(id),
      list: (id) => ownerNativePreviews.list(id),
    },
    offer: () => buildCurrentPreviewOffer(offerInput()),
    approvalOffer: () =>
      buildApprovalPreviewOffer({
        ...offerInput(),
        webAccessEnabled: deps.offerRoute().webAccessEnabled,
      }),
  });

  return {
    privatePreview,
    reserveClient,
    accessManagement,
    ownerRoutes,
    viewerApps,
    mountLocalPreviews: (server, local) => {
      const identity = { serverId: deps.serverId, daemonPublicKeyB64: deps.daemonPublicKeyB64 };
      const disposers = [
        mountLocalPreview(server, privatePreview, identity),
        mountRtcPreview(server, privatePreview, local.rtc, identity),
        mountStudioLocalPreview(server, {
          identity,
          authorities: studioLocalAuthorities,
          isConfiguredTarget: (target) => deps.scripts.isConfiguredService(target),
          offer: () => buildCurrentPreviewOffer(offerInput()),
          host: privatePreview,
        }),
        mountLocalNativePreview(server, nativePreviews.localOwnerChannel, identity),
      ];
      return () => {
        for (const dispose of disposers) dispose();
      };
    },
    nativePreviews,
    nativeDevelopment,
    connectedBuild,
    ownerNativePreviews,
    nativeBuildStatus: { read: (input) => nativePreviews.readBuildStatus(input) },
    attachNativeMedia: (attachment) => {
      nativeMediaSessions = new NativeMediaSessions({
        adapter: nativePreviews.channel,
        rtc: attachment.rtc,
        engine: nativeMediaEngine,
        // Enable only after installed browser media/input and revocation acceptance.
        enabled: () => false,
        relayAllowed: attachment.relayAllowed,
        getTurnServers: attachment.getTurnServers,
        reserveRelayClient: attachment.reserveRelayClient ?? reserveClient,
      });
      return nativeMediaSessions;
    },
    nativeTargets,
    previewLanSettings,
    previewOverlayAvailable,
    currentPreviewOffer,
    approvalPreviewOffer: () =>
      buildApprovalPreviewOffer({
        ...offerInput(),
        webAccessEnabled: deps.offerRoute().webAccessEnabled,
      }),
    listViewerAppTargets,
    previewManagement: {
      list: (...args) => privatePreview.access.list(...args),
      revoke: (...args) => privatePreview.access.revoke(...args),
      onRevocation: (...args) => privatePreview.access.onRevocation(...args),
    },
    dispose: async () => {
      unsubscribePreviewIdle();
      unsubscribeRuntimes();
      await nativeMediaSessions?.closeAll();
      await connectedBuild.close();
      await nativePreviews.dispose();
      await privatePreview.stopActiveSessions();
      sharedContent?.dispose();
    },
  };
}
