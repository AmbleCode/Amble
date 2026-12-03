import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import equal from "fast-deep-equal";
import { getDesktopHost, type ProviderInstallSnapshot } from "@/desktop/host";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import {
  allowsHostInstallers,
  isMacAppStoreDesktop,
} from "@/features/host-presence/host-distribution";
import { installRequestFailure } from "./install-request-failure";
import {
  deriveInstallSteps,
  furthestStage,
  installStageFromJob,
  type InstallStepId,
} from "./install-steps";

const providerIds = new Set(["codex", "claude", "opencode", "copilot", "pi", "omp"]);

function canUseLocalInstaller(
  serverId: string,
  localServerId: string | null,
  request: unknown,
): boolean {
  return Boolean(!isMacAppStoreDesktop() && request && localServerId === serverId);
}
type ProviderId = "codex" | "claude" | "opencode" | "copilot" | "pi" | "omp";

function activeInstall(
  phase: NonNullable<ProviderInstallSnapshot["job"]>["phase"] | undefined,
): boolean {
  return phase === "installing" || phase === "activating";
}

function selectedJob(
  snapshot: ProviderInstallSnapshot | undefined,
  serverId: string,
  provider: string,
) {
  const job = snapshot?.job;
  return job?.serverId === serverId && job.providerId === provider ? job : null;
}

function installationErrorMessage(
  error: { message: string } | null,
  job: ReturnType<typeof selectedJob>,
) {
  return error?.message || (job?.code ? job.message : "");
}

export function useProviderInstallation(
  serverId: string,
  provider: string,
  onInstalled: () => Promise<void>,
) {
  const localServerId = useLocalDaemonServerId();
  const client = useHostRuntimeClient(serverId);
  const remoteAvailable = useHostFeature(serverId, "providerInstallation");
  // An older host rejects the new field, so ask for the consent flow only where advertised.
  const remoteConsent = useHostFeature(serverId, "providerInstallConsent");
  const desktopRequest = getDesktopHost()?.providerInstallation;
  const editionAllowsInstallation = allowsHostInstallers({ serverId, localServerId });
  const local = canUseLocalInstaller(serverId, localServerId, desktopRequest);
  const available = editionAllowsInstallation && (local || Boolean(client && remoteAvailable));
  const request = useMemo(() => {
    if (!editionAllowsInstallation) return undefined;
    if (local && desktopRequest) return desktopRequest;
    if (!client || !remoteAvailable) return undefined;
    return async (input: {
      action: "status" | "install" | "cancel" | "consent";
      providerId?: string;
      serverId?: string;
      consentCapable?: boolean;
      decision?: "allow" | "deny";
    }) => {
      if (input.action === "status") return client.providerInstallStatus();
      if (!input.providerId || !providerIds.has(input.providerId))
        throw new Error("PROVIDER_INSTALL_UNAVAILABLE");
      if (input.action === "consent") {
        if (!remoteConsent || !input.decision) throw new Error("PROVIDER_INSTALL_UNAVAILABLE");
        return client.providerInstallConsent(input.providerId as ProviderId, input.decision);
      }
      if (input.action === "install")
        return remoteConsent && input.consentCapable
          ? client.providerInstallStart(input.providerId as ProviderId, false, {
              consentCapable: true,
            })
          : client.providerInstallStart(input.providerId as ProviderId);
      return client.providerInstallCancel(input.providerId as ProviderId);
    };
  }, [client, desktopRequest, editionAllowsInstallation, local, remoteAvailable, remoteConsent]);
  // The desktop bridge always ships with this renderer; a remote host must advertise it.
  const consentFlow = available && (local ? Boolean(desktopRequest) : remoteConsent);
  const [snapshot, setSnapshot] = useState<ProviderInstallSnapshot>();
  const [error, setError] = useState<{
    action: "status" | "install" | "cancel";
    message: string;
  } | null>(null);
  const [acknowledgedJob, setAcknowledgedJob] = useState<ProviderInstallSnapshot["job"]>();
  const [requesting, setRequesting] = useState(false);
  const [needsStatus, setNeedsStatus] = useState(true);
  const readStatus = useRef<(() => Promise<void>) | null>(null);
  const statusFailures = useRef(0);
  const active = useRef(false);
  const epoch = useRef(0);
  const completed = useRef(false);
  const pending = useRef(false);
  const statusRevision = useRef(0);
  const mutationInFlight = useRef(false);
  const job = selectedJob(snapshot, serverId, provider);
  const installing = activeInstall(job?.phase);
  // Furthest stage seen in this attempt; a failed job reports only its failure message.
  const [reached, setReached] = useState<InstallStepId | null>(null);
  const jobPhase = job?.phase;
  const jobMessage = job?.message;
  const jobRuntimeSource = job?.runtime?.source;
  useEffect(() => {
    if (!jobPhase || jobMessage === undefined) return;
    const stage = installStageFromJob({
      phase: jobPhase,
      message: jobMessage,
      runtime: jobRuntimeSource ? { source: jobRuntimeSource } : null,
    });
    setReached((previous) => furthestStage(previous, stage));
  }, [jobPhase, jobMessage, jobRuntimeSource]);
  useEffect(() => {
    active.current = true;
    const generation = ++epoch.current;
    const current = () => active.current && epoch.current === generation;
    completed.current = false;
    mutationInFlight.current = false;
    setSnapshot(undefined);
    setError(null);
    setAcknowledgedJob(undefined);
    setReached(null);
    setNeedsStatus(true);
    statusFailures.current = 0;
    let polling = false;
    const poll = async () => {
      if (!available || !request || polling || mutationInFlight.current) return;
      polling = true;
      const revision = statusRevision.current;
      try {
        const next = await request({ action: "status" });
        if (current() && revision === statusRevision.current) {
          statusFailures.current = 0;
          setSnapshot((previous) => (equal(previous, next) ? previous : next));
          setNeedsStatus(false);
          const nextJob = selectedJob(next, serverId, provider);
          setError((previous) =>
            previous?.action === "status" ||
            activeInstall(nextJob?.phase) ||
            nextJob?.phase === "installed"
              ? null
              : previous,
          );
        }
      } catch (cause) {
        if (current() && revision === statusRevision.current) {
          statusFailures.current += 1;
          setNeedsStatus(true);
          setError((previous) =>
            previous?.action === "install" || previous?.action === "cancel"
              ? previous
              : { action: "status", message: installRequestFailure(cause, "status") },
          );
        }
      } finally {
        polling = false;
      }
    };
    readStatus.current = poll;
    void poll();
    const refresh = () => void poll();
    if (typeof window !== "undefined") window.addEventListener("focus", refresh);
    const invalidate = () => {
      epoch.current++;
    };
    return () => {
      active.current = false;
      invalidate();
      readStatus.current = null;
      if (typeof window !== "undefined") window.removeEventListener("focus", refresh);
      if (available)
        void request?.({ action: "cancel", providerId: provider, serverId }).catch(() => {});
    };
  }, [available, request, provider, serverId]);
  // Timer cleanup must not cancel the installation or reset completion tracking.
  const polling = needsStatus || requesting || activeInstall(snapshot?.job?.phase);
  useEffect(() => {
    if (!available || !polling) return;
    // A failing status read is retried with backoff: over a slow or expired relay every
    // fixed one-second retry queued another request behind the one still unanswered.
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const failures = statusFailures.current;
      const delay = failures > 0 ? Math.min(1000 * 2 ** Math.min(failures - 1, 5), 30_000) : 1000;
      timer = setTimeout(() => {
        // A hidden window shows no progress; the focus handler reads status when it returns.
        const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
        void Promise.resolve(hidden ? undefined : readStatus.current?.()).finally(() => {
          if (!stopped) schedule();
        });
      }, delay);
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [available, polling]);
  useEffect(() => {
    if (job?.phase === "installed" && !completed.current) {
      completed.current = true;
      void onInstalled();
    }
  }, [job?.phase, onInstalled]);
  const install = useCallback(async () => {
    if (!available || !request || pending.current) return;
    const generation = epoch.current;
    const current = () => active.current && generation === epoch.current;
    const revision = ++statusRevision.current;
    mutationInFlight.current = true;
    pending.current = true;
    setRequesting(true);
    setError(null);
    setAcknowledgedJob(undefined);
    setReached(null);
    completed.current = false;
    try {
      const next = await request({
        action: "install",
        providerId: provider,
        serverId,
        ...(consentFlow ? { consentCapable: true } : {}),
      });
      if (current() && revision === statusRevision.current) {
        setSnapshot((previous) => (equal(previous, next) ? previous : next));
        setNeedsStatus(false);
      }
    } catch (cause) {
      if (current() && revision === statusRevision.current) {
        setNeedsStatus(true);
        setError({ action: "install", message: installRequestFailure(cause, "install") });
      }
    } finally {
      pending.current = false;
      if (current()) {
        // Also retire reads started while the mutation was pending.
        if (revision === statusRevision.current) {
          mutationInFlight.current = false;
          statusRevision.current++;
        }
        setRequesting(false);
      }
    }
  }, [available, request, provider, serverId, consentFlow]);
  const respondToConsent = useCallback(
    async (decision: "allow" | "deny") => {
      const generation = epoch.current;
      const current = () => active.current && generation === epoch.current;
      if (!available || !request) return;
      const revision = ++statusRevision.current;
      mutationInFlight.current = true;
      try {
        const next = await request({ action: "consent", providerId: provider, serverId, decision });
        if (current() && revision === statusRevision.current) {
          setSnapshot((previous) => (equal(previous, next) ? previous : next));
          setNeedsStatus(false);
        }
      } catch (cause) {
        if (current() && revision === statusRevision.current) {
          setNeedsStatus(true);
          setError({ action: "install", message: installRequestFailure(cause, "install") });
        }
      } finally {
        if (current() && revision === statusRevision.current) {
          mutationInFlight.current = false;
          statusRevision.current++;
        }
      }
    },
    [available, request, provider, serverId],
  );
  const cancel = useCallback(async () => {
    const generation = epoch.current;
    const current = () => active.current && generation === epoch.current;
    if (!available || !request) return;
    const revision = ++statusRevision.current;
    mutationInFlight.current = true;
    try {
      const next = await request({ action: "cancel", providerId: provider, serverId });
      if (current() && revision === statusRevision.current) {
        setSnapshot((previous) => (equal(previous, next) ? previous : next));
        setNeedsStatus(false);
        setError(null);
      }
    } catch (cause) {
      if (current() && revision === statusRevision.current) {
        setNeedsStatus(true);
        setError({ action: "cancel", message: installRequestFailure(cause, "cancel") });
      }
    } finally {
      if (current() && revision === statusRevision.current) {
        mutationInFlight.current = false;
        statusRevision.current++;
      }
    }
  }, [available, request, provider, serverId]);
  const dismissError = useCallback(
    (message: string) => {
      setError((current) => (current?.message === message ? null : current));
      if (installationErrorMessage(error, job) === message) setAcknowledgedJob(job);
    },
    [error, job],
  );
  return {
    ...(!editionAllowsInstallation ? { unavailableInStore: true } : {}),
    canInstall: available && Boolean(snapshot?.recipes.some((recipe) => recipe.id === provider)),
    installing: Boolean(installing || requesting),
    activating: job?.phase === "activating",
    message: job?.message ?? "",
    steps: deriveInstallSteps({ job: job ?? null, reached, consentFlow }),
    /** The host is waiting for the person to allow or decline installing Node.js and npm. */
    consent: job?.consent ? { secondsLeft: job.consent.secondsLeft } : null,
    runtime: job?.runtime ?? null,
    jobCode: job?.code ?? null,
    respondToConsent,
    error: installationErrorMessage(error, job === acknowledgedJob ? null : job),
    retryAvailable: acknowledgedJob !== undefined && job === acknowledgedJob,
    dismissError,
    install,
    cancel,
  };
}
export type ProviderInstallation = ReturnType<typeof useProviderInstallation>;
