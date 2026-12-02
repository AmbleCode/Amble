import { useCallback, useEffect, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ProviderInstallSnapshot } from "@getpaseo/protocol/provider-install";

export type Recipe = ProviderInstallSnapshot["recipes"][number];
type Job = ProviderInstallSnapshot["job"];
type Client = Pick<
  DaemonClient,
  "providerInstallStatus" | "providerInstallStart" | "providerInstallCancel"
>;

export function working(job: Job | undefined): boolean {
  return job?.phase === "installing" || job?.phase === "activating";
}

// Start/cancel and cheap status responses deliberately omit version inspection.
function mergeStatus(
  previous: ProviderInstallSnapshot | null,
  next: ProviderInstallSnapshot,
  inspected: boolean,
): ProviderInstallSnapshot {
  if (inspected || !previous) return next;
  return {
    ...next,
    recipes: next.recipes.map((recipe) => {
      const prior = previous.recipes.find(
        (item) => item.id === recipe.id && item.version === recipe.version,
      );
      return prior ? { ...prior, ...recipe } : recipe;
    }),
  };
}

export function useCliUpdate({
  active,
  client,
  serverId,
  refresh,
}: {
  active: boolean;
  client: Client | null;
  serverId: string;
  refresh: () => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState<ProviderInstallSnapshot | null>(null);
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [error, setError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const state = useRef(snapshot);
  const epoch = useRef(0);
  const revision = useRef(0);
  const target = useRef<Recipe | null>(null);
  const mutating = useRef(false);
  const completed = useRef<string | null>(null);
  const readStatus = useRef<((inspect: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    const generation = ++epoch.current;
    mutating.current = false;
    setRequesting(false);
    setCancelling(false);
    setSelected(null);
    target.current = null;
    setError("");
    setRefreshError("");
    state.current = null;
    setSnapshot(null);
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reading: Promise<void> | null = null;
    let statusFailed = false;
    let failures = 0;
    const current = () => !disposed && epoch.current === generation;
    const publish = (next: ProviderInstallSnapshot, inspected: boolean) => {
      state.current = mergeStatus(state.current, next, inspected);
      setSnapshot(state.current);
    };
    const check = async (inspect: boolean) => {
      if (reading) {
        await reading;
        return check(inspect);
      }
      if (!current() || !active || !client || mutating.current) return;
      const version = revision.current;
      reading = (async () => {
        try {
          const result = await client.providerInstallStatus(inspect);
          if (!current() || version !== revision.current) return;
          publish(result, inspect);
          const updated = result.recipes.find((recipe) => recipe.id === target.current?.id);
          if (
            inspect &&
            target.current &&
            result.job?.providerId === target.current.id &&
            result.job.phase === "installed" &&
            (updated?.installedVersion !== target.current.version ||
              updated.source !== "managed" ||
              updated.updateAvailable !== false)
          )
            setError(
              `Could not confirm ${target.current.label} v${target.current.version}. Open AI & Agents to check CLI setup.`,
            );
          else if (statusFailed || working(result.job) || result.job?.phase === "installed")
            setError("");
          statusFailed = false;
          failures = 0;
        } catch {
          if (!current() || version !== revision.current) return;
          statusFailed = true;
          failures += 1;
          setError("Could not check the CLI update. Reconnecting to this computer…");
        }
      })();
      await reading;
      reading = null;
    };
    const nextPollDelay = (inspect: boolean) => {
      // A slow or expired remote path made every retry another host-side CLI inspection.
      if (statusFailed) return Math.min(1000 * 2 ** Math.min(failures - 1, 5), 30_000);
      if (working(state.current?.job) || mutating.current || !inspect) return 1000;
      return 5 * 60 * 1000;
    };
    const poll = async (forceInspection = false) => {
      const inspect = forceInspection || !working(state.current?.job);
      await check(inspect);
      if (current()) {
        clearTimeout(timer);
        timer = setTimeout(() => void poll(), nextPollDelay(inspect));
      }
    };
    readStatus.current = async (inspect) => {
      clearTimeout(timer);
      await poll(inspect);
    };
    if (active) void poll();
    else {
      state.current = null;
      setSnapshot(null);
    }
    return () => {
      disposed = true;
      epoch.current = generation + 1;
      readStatus.current = null;
      clearTimeout(timer);
    };
  }, [active, client, serverId]);

  const job = snapshot?.job?.serverId === serverId ? snapshot.job : null;
  const completedKey = job
    ? `${job.providerId}:${
        snapshot?.recipes.find((recipe) => recipe.id === job.providerId)?.version
      }`
    : null;
  useEffect(() => {
    if (!active || job?.phase !== "installed" || completed.current === completedKey) return;
    // The host has already verified the selected executable before reporting installed.
    completed.current = completedKey;
    const generation = epoch.current;
    const version = revision.current;
    void refresh().catch(() => {
      if (epoch.current === generation && revision.current === version)
        setRefreshError(
          "The CLI updated, but models could not refresh. Open AI & Agents to retry.",
        );
    });
  }, [active, completedKey, job?.phase, refresh]);

  const mutate = useCallback(
    async (recipe: Recipe, cancel = false) => {
      if (!active || !client || mutating.current) return;
      const generation = epoch.current;
      mutating.current = true;
      revision.current++;
      setRequesting(true);
      setCancelling(cancel);
      setSelected(recipe);
      target.current = recipe;
      setError("");
      setRefreshError("");
      completed.current = null;
      if (!cancel && state.current) {
        state.current = { ...state.current, job: null };
        setSnapshot(state.current);
      }
      try {
        const next = cancel
          ? await client.providerInstallCancel(recipe.id)
          : await client.providerInstallStart(recipe.id, true);
        if (epoch.current !== generation) return;
        state.current = mergeStatus(state.current, next, false);
        setSnapshot(state.current);
      } catch {
        if (epoch.current === generation)
          setError(
            cancel
              ? "Could not confirm cancellation. Checking the CLI update status…"
              : "Could not confirm the CLI update started. Checking its status…",
          );
      } finally {
        if (epoch.current === generation) {
          mutating.current = false;
          revision.current++;
          setRequesting(false);
          // Refresh version metadata after a terminal result, including a lost acknowledgement.
          void readStatus.current?.(!working(state.current?.job));
        }
      }
    },
    [active, client],
  );

  const clearSelection = useCallback(() => {
    setSelected(null);
    target.current = null;
    setError("");
    setRefreshError("");
  }, []);
  return {
    snapshot,
    selected,
    job,
    error: error || refreshError,
    requesting,
    cancelling,
    mutate,
    clearSelection,
  };
}
