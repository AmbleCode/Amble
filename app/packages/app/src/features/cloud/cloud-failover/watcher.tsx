import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { usePathname, router } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useToast } from "@/contexts/toast-api-context";
import { PairLinkModal } from "@/hosts/add-host/internal/pair-link-modal";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatus,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import {
  markCloudFallbackHost,
  navigateToFailoverWorkspace,
  useIsLastWorkspaceSelectionHydrated,
  useLastWorkspaceSelection,
} from "@/stores/navigation-active-workspace-store";
import { useSessionStore } from "@/stores/session-store";
import { pairAccountHostOffer } from "@/features/account-billing/account";
import { captureAccountSessionScope } from "@/features/account-billing/account/session/index";
import { selectHostFeature } from "@/runtime/host-features";
import {
  createDefaultCloudWorkspacesClient,
  cloudOwnerPairingUrl,
  type CloudReturnSummary,
  type CloudWorkspacesClient,
  returnCloudFiles,
} from "@/features/cloud/cloud-workspaces";
import { buildHostRootRoute, parseServerIdFromPathname } from "@/utils/host-routes";
import { runCloudFailover } from "./model";
import type {
  CloudFailoverCode,
  CloudFailoverOutcome,
  CloudFailoverProgress,
  RunCloudFailover,
  RunCloudFailoverReturn,
} from "./contract";
import {
  CLOUD_FAILOVER_COOLDOWN_MS,
  cloudFailoverMessage,
  isCloudFailoverSource,
  isRestrictedCloudFailoverRoute,
  shouldStartCloudFailover,
  shouldReturnCloudWork,
  type CloudFailoverConnectionStatus,
} from "./decision";

export interface CloudFailoverWatchProps {
  /** Test seam; the app uses the real orchestration. */
  run?: RunCloudFailover;
  createClient?: () => CloudWorkspacesClient | null;
  runReturn?: RunCloudFailoverReturn;
}

const returnToSource: RunCloudFailoverReturn = async (deps) => {
  const runtime = getHostRuntimeStore();
  const source = runtime.getClient(deps.sourceServerId);
  const session = useSessionStore.getState().sessions[deps.sourceServerId];
  const supported = () => {
    const state = useSessionStore.getState();
    return (
      selectHostFeature(state, deps.sourceServerId, "cloudCheckpoints") &&
      selectHostFeature(state, deps.sourceServerId, "cloudCheckpointSafeReturn")
    );
  };
  const unavailable = { status: "unavailable", applied: 0, conflicts: 0, failed: 0 } as const;
  if (!source || !supported() || !session?.workspaces) return unavailable;
  const workspaces = [...session.workspaces.values()]
    .filter((workspace) => !workspace.archivingAt && !workspace.background)
    .map((workspace) => ({ workspaceId: workspace.id, projectId: workspace.projectId }));
  const current = () =>
    deps.isCurrent() &&
    supported() &&
    runtime.getClient(deps.sourceServerId) === source &&
    runtime.getSnapshot(deps.sourceServerId)?.connectionStatus === "online";
  return returnCloudFiles({
    ...deps,
    workspaces,
    isCurrent: current,
    request: async (input) => {
      const workspace = useSessionStore
        .getState()
        .sessions[deps.sourceServerId]?.workspaces.get(input.workspaceId);
      const original = workspaces.find((item) => item.workspaceId === input.workspaceId);
      if (!current() || !original || workspace?.projectId !== original.projectId)
        throw new Error("CLOUD_CHECKPOINT_DENIED");
      return source.cloudCheckpoint(input);
    },
  });
};

function isIndexPath(pathname: string): boolean {
  return pathname === "" || pathname === "/";
}

function progressMessage(progress: CloudFailoverProgress): string | null {
  switch (progress.phase) {
    case "listing":
      return null;
    case "creating":
      return "Setting up your cloud computer...";
    case "starting":
      return "Starting your cloud computer...";
    case "waiting":
      return "Waiting for your cloud computer...";
    case "connecting":
      return "Connecting to your cloud computer...";
    case "paired":
      return "Cloud computer ready. Connecting...";
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    function onAbort() {
      clearTimeout(timer);
      finish();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Connect the already-paired cloud host and open its first ordinary workspace.
 * The navigation deliberately does not replace the last-workspace preference,
 * so the next launch still prefers the person's own computer.
 */
async function connectCloudHost(serverId: string, signal: AbortSignal): Promise<boolean> {
  const store = getHostRuntimeStore();
  const profileDeadline = Date.now() + 5_000;
  while (
    !signal.aborted &&
    !store.getHosts().some((host) => host.serverId === serverId) &&
    Date.now() < profileDeadline
  ) {
    await delay(100, signal);
  }
  if (signal.aborted) return false;
  store.ensureConnected(serverId);
  const connectDeadline = Date.now() + 30_000;
  while (!signal.aborted && Date.now() < connectDeadline) {
    const snapshot = store.getSnapshot(serverId);
    if (snapshot?.connectionStatus === "online") break;
    if (snapshot?.authFailureReason) return false;
    await delay(250, signal);
  }
  if (signal.aborted) return false;
  if (store.getSnapshot(serverId)?.connectionStatus !== "online") return false;

  const session = useSessionStore.getState().sessions[serverId];
  const workspace = session?.workspaces
    ? [...session.workspaces.values()].find(
        (candidate) => !candidate.archivingAt && !candidate.background,
      )
    : undefined;
  markCloudFallbackHost(serverId);
  if (workspace) {
    navigateToFailoverWorkspace({ serverId, workspaceId: workspace.id });
  } else {
    router.replace(buildHostRootRoute(serverId));
  }
  return true;
}

interface ReturnSource {
  sourceServerId: string;
  cloudComputerId: string;
}
type AccountScope = ReturnType<typeof captureAccountSessionScope>;

const RETURN_MESSAGES: Record<CloudReturnSummary["status"], string> = {
  returned: "Cloud file changes returned to your computer.",
  conflicts:
    "Cloud return needs review. Local edits were kept. Open Cloud settings > Transfer work to review conflicts.",
  unavailable:
    "Cloud file return is unavailable. Open Cloud settings > Transfer work to check source access.",
  unknown:
    "Cloud file return result is unknown. Check your files and Cloud settings before trying again.",
  unchanged: "",
  cancelled: "",
  disabled: "",
};

/**
 * Watches the original PC after cloud navigation and returns cloud edits once per
 * failover. Navigation does not cancel an attempt: the single attempt is the replay
 * fence, so it runs to completion unless the account, source or route stops being current.
 */
function useCloudFailoverReturn(options: {
  returnSource: ReturnSource | null;
  attemptedRef: MutableRefObject<boolean>;
  accountScopeRef: MutableRefObject<AccountScope | null>;
  pathname: string;
  pathnameRef: MutableRefObject<string>;
  runReturn: RunCloudFailoverReturn;
  createClientRef: MutableRefObject<() => CloudWorkspacesClient | null>;
  toastRef: MutableRefObject<ReturnType<typeof useToast>>;
}) {
  const { returnSource, attemptedRef, accountScopeRef, pathname, pathnameRef, runReturn } = options;
  const { createClientRef, toastRef } = options;
  const sourceStatus = useHostRuntimeConnectionStatus(returnSource?.sourceServerId ?? "");
  const sourceSnapshot = useHostRuntimeSnapshot(returnSource?.sourceServerId ?? "");
  const authFailureReason = sourceSnapshot?.authFailureReason ?? null;
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (
      !returnSource ||
      !shouldReturnCloudWork({
        sourceServerId: returnSource.sourceServerId,
        connectionStatus: sourceStatus as CloudFailoverConnectionStatus,
        authFailureReason,
        pathname,
        attempted: attemptedRef.current,
      }) ||
      !accountScopeRef.current?.isCurrent()
    )
      return;
    const client = createClientRef.current();
    if (!client) return;
    // A single attempt per failover also fences uncertain writes from automatic replay.
    attemptedRef.current = true;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const current = () =>
      !controller.signal.aborted && accountScopeRef.current?.isCurrent() === true;
    const show = (message: string, variant: "success" | "warning") => {
      if (message && current()) toastRef.current.show(message, { variant, durationMs: 6000 });
    };
    void runReturn({
      ...returnSource,
      client,
      signal: controller.signal,
      isCurrent: () => current() && !isRestrictedCloudFailoverRoute(pathnameRef.current),
    })
      .then((result) => {
        show(RETURN_MESSAGES[result.status], result.status === "returned" ? "success" : "warning");
        return result;
      })
      .catch(() => show(RETURN_MESSAGES.unavailable, "warning"));
  }, [
    returnSource,
    sourceStatus,
    authFailureReason,
    pathname,
    runReturn,
    attemptedRef,
    accountScopeRef,
    createClientRef,
    pathnameRef,
    toastRef,
  ]);

  useEffect(() => () => controllerRef.current?.abort(), []);
}

/**
 * App-wide local-to-cloud continuity watcher. It only reacts when the selected
 * main computer is unreachable, uses the existing account-scoped Cloud control
 * and host admission owners, and never interrupts an active session or opens an
 * app-only viewer route.
 */
export function CloudFailoverWatch({
  run = runCloudFailover,
  createClient = createDefaultCloudWorkspacesClient,
  runReturn = returnToSource,
}: CloudFailoverWatchProps = {}) {
  const pathname = usePathname();
  const toast = useToast();
  const local = useLocalDaemonServerIdState();
  const localIdResolved = local.status === "resolved";
  const localServerId = localIdResolved ? local.serverId : null;
  const lastSelection = useLastWorkspaceSelection();
  const lastSelectionHydrated = useIsLastWorkspaceSelectionHydrated();
  const routeServerId = parseServerIdFromPathname(pathname);
  const selectedServerId =
    routeServerId ??
    (isIndexPath(pathname) && lastSelectionHydrated ? (lastSelection?.serverId ?? null) : null);
  const snapshot = useHostRuntimeSnapshot(selectedServerId ?? "");
  const status = useHostRuntimeConnectionStatus(selectedServerId ?? "");
  const authFailureReason = snapshot?.authFailureReason ?? null;

  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [pairingUrl, setPairingUrl] = useState<string | null>(null);
  const pairingUrlRef = useRef<string | null>(null);
  pairingUrlRef.current = pairingUrl;
  const cloudHostRef = useRef<string | null>(null);
  const [returnSource, setReturnSource] = useState<ReturnSource | null>(null);
  const pendingReturnRef = useRef<ReturnSource | null>(null);
  const returnAttemptedRef = useRef(false);
  const accountScopeRef = useRef<AccountScope | null>(null);
  const notifiedCodesRef = useRef(new Set<string>());
  const offlineSinceRef = useRef<number | null>(null);
  offlineSinceRef.current = offlineSince;
  const attemptRef = useRef<{
    active: boolean;
    cooldownUntil: number;
    controller: AbortController | null;
  }>({ active: false, cooldownUntil: 0, controller: null });
  const contextRef = useRef({
    localServerId,
    localIdResolved,
    selectedServerId,
    cloudHostServerId: cloudHostRef.current,
    connectionStatus: status as CloudFailoverConnectionStatus,
    authFailureReason,
    pathname,
  });
  contextRef.current = {
    localServerId,
    localIdResolved,
    selectedServerId,
    cloudHostServerId: cloudHostRef.current,
    connectionStatus: status as CloudFailoverConnectionStatus,
    authFailureReason,
    pathname,
  };
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const runRef = useRef(run);
  runRef.current = run;
  const createClientRef = useRef(createClient);
  createClientRef.current = createClient;
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const finishCloudHost = useCallback(async (serverId: string, controller: AbortController) => {
    const connected = await connectCloudHost(serverId, controller.signal);
    if (controller.signal.aborted) return;
    if (connected) {
      cloudHostRef.current = serverId;
      // The route change normally clears this; keeping a short guard prevents a
      // repeated attempt if a route transition is delayed or fails.
      attemptRef.current.cooldownUntil = Date.now() + CLOUD_FAILOVER_COOLDOWN_MS;
      toastRef.current.show("Using your cloud computer", {
        variant: "success",
        durationMs: 3500,
      });
      return;
    }
    toastRef.current.show(
      "The cloud computer is running but this phone could not connect yet. Open Settings > Account to check it.",
      { variant: "warning", durationMs: 5000 },
    );
    attemptRef.current.cooldownUntil = Date.now() + CLOUD_FAILOVER_COOLDOWN_MS;
  }, []);

  const handleUnavailable = useCallback((code: CloudFailoverCode) => {
    if (code === "CLOUD_FALLBACK_DISABLED") {
      attemptRef.current.cooldownUntil = Date.now() + 10 * 60_000;
      return;
    }
    const stable =
      code === "CLOUD_FALLBACK_NO_COMPUTER" ||
      code === "CLOUD_FALLBACK_AUTH_REQUIRED" ||
      code === "CLOUD_FALLBACK_SUBSCRIPTION_REQUIRED";
    if (!stable || !notifiedCodesRef.current.has(code)) {
      // Signed out is a normal state, not a problem to announce; the cooldown still applies.
      const message = code === "CLOUD_FALLBACK_AUTH_REQUIRED" ? "" : cloudFailoverMessage(code);
      if (message) toastRef.current.show(message, { variant: "warning", durationMs: 5000 });
      notifiedCodesRef.current.add(code);
    }
    attemptRef.current.cooldownUntil =
      Date.now() + (stable ? 10 * 60_000 : CLOUD_FAILOVER_COOLDOWN_MS);
  }, []);

  const attemptFailover = useCallback(async () => {
    if (pairingUrlRef.current) return;
    const context = contextRef.current;
    const offline = offlineSinceRef.current;
    if (offline === null) return;
    const now = Date.now();
    if (
      !shouldStartCloudFailover({
        ...context,
        offlineForMs: now - offline,
        attemptActive: attemptRef.current.active,
        cooldownUntil: attemptRef.current.cooldownUntil,
        now,
      })
    )
      return;
    const client = createClientRef.current();
    if (!client) {
      return;
    }

    attemptRef.current.active = true;
    accountScopeRef.current?.release();
    accountScopeRef.current = captureAccountSessionScope();
    const controller = new AbortController();
    attemptRef.current.controller = controller;
    let lastProgress = "";
    try {
      const outcome: CloudFailoverOutcome = await runRef.current({
        client,
        signal: controller.signal,
        requestId: () => randomUUID(),
        createIfMissing: true,
        pairOffer: async (offer) => {
          await pairAccountHostOffer(offer);
          return offer.serverId;
        },
        onProgress: (progress) => {
          const message = progressMessage(progress);
          if (!message || message === lastProgress) return;
          lastProgress = message;
          toastRef.current.show(message, { variant: "info", durationMs: 4000 });
        },
      });
      if (controller.signal.aborted) return;
      if (!accountScopeRef.current?.isCurrent()) return;
      if (outcome.kind === "ready") {
        if (context.selectedServerId) {
          returnAttemptedRef.current = false;
          setReturnSource({
            sourceServerId: context.selectedServerId,
            cloudComputerId: outcome.computerId,
          });
        }
        await finishCloudHost(outcome.serverId, controller);
        return;
      }
      if (outcome.kind === "pairing-required") {
        pendingReturnRef.current = context.selectedServerId
          ? { sourceServerId: context.selectedServerId, cloudComputerId: outcome.computerId }
          : null;
        setPairingUrl(cloudOwnerPairingUrl(outcome.invitation));
        attemptRef.current.cooldownUntil = Date.now() + CLOUD_FAILOVER_COOLDOWN_MS;
        toastRef.current.show("Pair your cloud computer on this phone to continue.", {
          variant: "info",
          durationMs: 4000,
        });
        return;
      }
      if (outcome.kind === "unavailable") handleUnavailable(outcome.code);
    } catch {
      if (!controller.signal.aborted) {
        toastRef.current.show(cloudFailoverMessage("CLOUD_FALLBACK_UNAVAILABLE"), {
          variant: "warning",
          durationMs: 5000,
        });
        attemptRef.current.cooldownUntil = Date.now() + CLOUD_FAILOVER_COOLDOWN_MS;
      }
    } finally {
      attemptRef.current.active = false;
      if (attemptRef.current.controller === controller) attemptRef.current.controller = null;
    }
  }, [finishCloudHost, handleUnavailable]);

  useCloudFailoverReturn({
    returnSource,
    attemptedRef: returnAttemptedRef,
    accountScopeRef,
    pathname,
    pathnameRef,
    runReturn,
    createClientRef,
    toastRef,
  });

  useEffect(
    () => () => {
      attemptRef.current.controller?.abort();
      accountScopeRef.current?.release();
    },
    [],
  );

  useEffect(() => {
    const source = isCloudFailoverSource({
      localServerId,
      selectedServerId,
      cloudHostServerId: cloudHostRef.current,
    });
    const unreachable = status === "offline" || status === "error";
    if (!localIdResolved || !source || !unreachable || authFailureReason) {
      setOfflineSince(null);
      return;
    }
    setOfflineSince((previous) => previous ?? Date.now());
  }, [localIdResolved, localServerId, selectedServerId, status, authFailureReason]);

  useEffect(() => {
    if (offlineSince === null) return;
    const tick = () => {
      void attemptFailover();
    };
    tick();
    const timer = setInterval(tick, 1_000);
    return () => clearInterval(timer);
  }, [offlineSince, attemptFailover]);

  useEffect(() => {
    const source = isCloudFailoverSource({
      localServerId,
      selectedServerId,
      cloudHostServerId: cloudHostRef.current,
    });
    if (!localIdResolved || status === "online" || !source) {
      attemptRef.current.controller?.abort();
      attemptRef.current.controller = null;
      attemptRef.current.cooldownUntil = 0;
    }
  }, [localIdResolved, localServerId, selectedServerId, status]);

  const handlePairingClose = useCallback(() => {
    setPairingUrl(null);
    attemptRef.current.cooldownUntil = Date.now() + CLOUD_FAILOVER_COOLDOWN_MS * 5;
  }, []);

  const handlePairingSaved = useCallback(
    ({ serverId }: { serverId: string }) => {
      setPairingUrl(null);
      if (!accountScopeRef.current?.isCurrent()) return;
      cloudHostRef.current = serverId;
      returnAttemptedRef.current = false;
      setReturnSource(pendingReturnRef.current);
      const controller = new AbortController();
      attemptRef.current.controller?.abort();
      attemptRef.current.controller = controller;
      void finishCloudHost(serverId, controller).finally(() => {
        if (attemptRef.current.controller === controller) attemptRef.current.controller = null;
      });
    },
    [finishCloudHost],
  );

  if (!pairingUrl) return null;
  return (
    <PairLinkModal
      visible
      initialUrl={pairingUrl}
      onClose={handlePairingClose}
      onSaved={handlePairingSaved}
    />
  );
}
