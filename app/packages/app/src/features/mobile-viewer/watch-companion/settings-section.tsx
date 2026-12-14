import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import {
  SettingsAddRow,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { watchCompanionModule } from "./platform";
import type { NativeWatchModule, NativeWatchStatus } from "./bridge";
import { WATCH_MAX_QUICK_ASKS } from "./contract";
import { useWatchQuickAsks } from "./quick-asks";
import { summarizeWatchLog } from "./log";
import { ringWatch, useWatchRing } from "./ring";
import { useWatchLiveRuntime } from "./use-watch-runtime";
import { useHosts } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import { confirmDialog } from "@/utils/confirm-dialog";
import { settingsStyles } from "@/styles/settings";
import { AppearanceText as Text } from "@/appearance/text";

/** Paired watch state, what it can do, and the metadata problem log. iOS builds only. */
export function WatchSettingsSection() {
  const module = useMemo(() => watchCompanionModule(), []);
  if (!module) return null;
  return <WatchSettingsContent module={module} />;
}

const QUICK_ASK_PLACES = Array.from({ length: WATCH_MAX_QUICK_ASKS }, (_, place) => place);

/** Up to six sentences the watch can send to a Bot after showing them for review. */
function QuickAsksSection() {
  const { t } = useTranslation();
  const drafts = useWatchQuickAsks((state) => state.drafts);
  const add = useWatchQuickAsks((state) => state.add);
  useEffect(() => useWatchQuickAsks.getState().tidy, []);
  return (
    <SettingsSection title={t("watchCompanion.quickAsks.title")} testID="watch-quick-asks">
      <SettingsCard>
        <SettingsRow label={t("watchCompanion.quickAsks.hint")} />
        {/* Lines are only removed when the page closes, so each keeps its place. */}
        {QUICK_ASK_PLACES.slice(0, drafts.length).map((place) => (
          <QuickAskRow key={place} index={place} initialValue={drafts[place]!} />
        ))}
        {drafts.length < WATCH_MAX_QUICK_ASKS ? (
          <SettingsAddRow label={t("watchCompanion.quickAsks.add")} onPress={add} />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

function QuickAskRow({ index, initialValue }: { index: number; initialValue: string }) {
  const { t } = useTranslation();
  const set = useWatchQuickAsks((state) => state.set);
  const change = useCallback((text: string) => set(index, text), [index, set]);
  return (
    <SettingsInput
      label={t("watchCompanion.quickAsks.item", { number: index + 1 })}
      initialValue={initialValue}
      onChangeText={change}
      placeholder={t("watchCompanion.quickAsks.placeholder")}
    />
  );
}

function useWatchStatus(module: NativeWatchModule) {
  const [status, setStatus] = useState<NativeWatchStatus | null>(null);
  useEffect(() => {
    let active = true;
    if (typeof module.getStatus !== "function") return;
    const load = () => {
      void module
        .getStatus()
        .then((value) => {
          if (active) setStatus(value);
          return undefined;
        })
        .catch(() => {
          return undefined;
        });
    };
    load();
    const subscription = module.addListener("onStatus", (value) => {
      if (active) setStatus(value);
    });
    const timer = setInterval(load, 15_000);
    return () => {
      active = false;
      subscription.remove();
      clearInterval(timer);
    };
  }, [module]);
  return status;
}

function WatchSettingsContent({ module }: { module: NativeWatchModule }) {
  const { t } = useTranslation();
  const toast = useToast();
  const status = useWatchStatus(module);
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState(false);

  const loadLog = useCallback(async () => {
    if (typeof module.getProblemLog !== "function") return;
    try {
      setLog(await module.getProblemLog());
    } catch {
      setLog("");
    }
  }, [module]);

  useEffect(() => {
    void loadLog();
  }, [loadLog]);

  const hosts = useHosts();
  const [serverId, setServerId] = useState<string | null>(hosts[0]?.serverId ?? null);
  useEffect(() => {
    if (!serverId || !hosts.some((host) => host.serverId === serverId))
      setServerId(hosts[0]?.serverId ?? null);
  }, [hosts, serverId]);
  const runtime = useWatchLiveRuntime(serverId);
  const hostOptions = hosts.map((host) => ({ value: host.serverId, label: host.label }));

  const ring = useWatchRing();
  const [ringTargetKey, setRingTargetKey] = useState("");
  useEffect(() => {
    if (!ring.targets.some((target) => target.targetKey === ringTargetKey))
      setRingTargetKey(ring.targets[0]?.targetKey ?? "");
  }, [ring.targets, ringTargetKey]);
  const ringOptions = ring.targets.map((target) => ({
    value: target.targetKey,
    label: target.label,
  }));

  const ringSelected = useCallback(() => {
    const target = ring.targets.find((item) => item.targetKey === ringTargetKey);
    if (!target) return;
    if (ringWatch(target)) toast.show(t("watchCompanion.ring.sent", { title: target.title }));
    else toast.show(t("watchCompanion.ring.failed"));
  }, [ring.targets, ringTargetKey, t, toast]);

  const installRuntime = useCallback(async () => {
    const host = hosts.find((item) => item.serverId === serverId);
    const confirmed = await confirmDialog({
      title: t("watchCompanion.runtime.installTitle"),
      message: t("watchCompanion.runtime.installMessage", { host: host?.label ?? "" }),
      confirmLabel: t("watchCompanion.runtime.install"),
    });
    if (!confirmed) return;
    try {
      const ok = await runtime.install();
      toast.show(ok ? t("watchCompanion.runtime.installed") : t("watchCompanion.runtime.failed"));
    } catch {
      toast.show(t("watchCompanion.runtime.failed"));
    }
  }, [hosts, runtime, serverId, t, toast]);

  const removeRuntime = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("watchCompanion.runtime.removeTitle"),
      message: t("watchCompanion.runtime.removeMessage"),
      confirmLabel: t("watchCompanion.runtime.remove"),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      const ok = await runtime.remove();
      toast.show(ok ? t("watchCompanion.runtime.removed") : t("watchCompanion.runtime.failed"));
    } catch {
      toast.show(t("watchCompanion.runtime.failed"));
    }
  }, [runtime, t, toast]);

  const runtimeLabel = (() => {
    switch (runtime.view.status) {
      case "ready":
        return t("watchCompanion.runtime.statusInstalled", {
          version: runtime.view.version ?? "",
        });
      case "absent":
        return t("watchCompanion.runtime.statusAbsent");
      case "unavailable":
        return t("watchCompanion.runtime.unavailable");
      default:
        return t("watchCompanion.runtime.loading");
    }
  })();

  const summary = useMemo(() => summarizeWatchLog(log), [log]);
  const lastSnapshot = status?.lastSnapshotAt
    ? new Date(status.lastSnapshotAt).toLocaleString()
    : t("watchCompanion.status.never");

  const share = useCallback(async () => {
    if (typeof module.exportProblemLog !== "function") {
      toast.show(t("watchCompanion.log.shareFailed"));
      return;
    }
    setBusy(true);
    try {
      const uri = await module.exportProblemLog();
      if (!uri) {
        toast.show(t("watchCompanion.log.empty"));
        return;
      }
      const Sharing = await import("expo-sharing");
      if (!(await Sharing.isAvailableAsync())) {
        toast.show(t("watchCompanion.log.shareFailed"));
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: "application/x-ndjson",
        dialogTitle: t("watchCompanion.log.share"),
      });
      toast.show(t("watchCompanion.log.shared"));
    } catch {
      toast.show(t("watchCompanion.log.shareFailed"));
    } finally {
      setBusy(false);
    }
  }, [module, t, toast]);

  const clear = useCallback(async () => {
    const confirmed = await confirmDialog({
      title: t("watchCompanion.log.clearTitle"),
      message: t("watchCompanion.log.clearMessage"),
      confirmLabel: t("watchCompanion.log.clear"),
      destructive: true,
    });
    if (!confirmed) return;
    if (typeof module.clearProblemLog !== "function") {
      toast.show(t("watchCompanion.log.shareFailed"));
      return;
    }
    setBusy(true);
    try {
      await module.clearProblemLog();
      setLog("");
      toast.show(t("watchCompanion.log.cleared"));
    } catch {
      toast.show(t("watchCompanion.log.shareFailed"));
    } finally {
      setBusy(false);
    }
  }, [module, t, toast]);

  return (
    <>
      <SettingsSection title={t("watchCompanion.title")} testID="watch-settings">
        <SettingsCard>
          {status?.supported === false ? (
            <SettingsRow label={t("watchCompanion.status.unavailable")} />
          ) : null}
          <SettingsRow
            label={t("watchCompanion.status.paired")}
            hint={status?.paired ? t("watchCompanion.status.yes") : t("watchCompanion.status.no")}
          />
          <SettingsRow
            label={t("watchCompanion.status.installed")}
            hint={
              status?.installed ? t("watchCompanion.status.yes") : t("watchCompanion.status.no")
            }
          />
          <SettingsRow
            label={t("watchCompanion.status.reachable")}
            hint={
              status?.reachable ? t("watchCompanion.status.yes") : t("watchCompanion.status.no")
            }
          />
          <SettingsRow label={t("watchCompanion.status.lastSnapshot")} hint={lastSnapshot} />
          <SettingsRow
            label={t("watchCompanion.background.title")}
            hint={t("watchCompanion.background.hint")}
          />
        </SettingsCard>
      </SettingsSection>
      <QuickAsksSection />
      <SettingsSection title={t("watchCompanion.capabilities.title")} testID="watch-capabilities">
        <SettingsCard>
          {(["voiceNotes", "approvals", "fullCommand", "queuedSend", "liveCalls"] as const).map(
            (key) => (
              <SettingsRow
                key={key}
                label={t(`watchCompanion.capabilities.${key}`)}
                hint={t(`watchCompanion.capabilities.hints.${key}`)}
              />
            ),
          )}
        </SettingsCard>
      </SettingsSection>
      {ring.ready && ring.available ? (
        <SettingsSection title={t("watchCompanion.ring.title")} testID="watch-ring">
          <SettingsCard>
            {ring.targets.length === 0 ? (
              <SettingsRow label={t("watchCompanion.ring.none")} />
            ) : (
              <>
                <SettingsSelect
                  label={t("watchCompanion.ring.agent")}
                  hint={t("watchCompanion.ring.hint")}
                  value={ringTargetKey}
                  options={ringOptions}
                  onValueChange={setRingTargetKey}
                />
                <SettingsRow label={t("watchCompanion.ring.action")}>
                  <Button variant="secondary" onPress={ringSelected}>
                    {t("watchCompanion.ring.action")}
                  </Button>
                </SettingsRow>
              </>
            )}
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {hostOptions.length > 0 ? (
        <SettingsSection title={t("watchCompanion.runtime.title")} testID="watch-runtime">
          <SettingsCard>
            <SettingsSelect
              label={t("watchCompanion.runtime.host")}
              value={serverId ?? hostOptions[0]!.value}
              options={hostOptions}
              onValueChange={setServerId}
            />
            <SettingsRow
              label={t("watchCompanion.runtime.status")}
              hint={runtime.view.error ?? runtimeLabel}
            />
            <SettingsRow
              label={t("watchCompanion.runtime.action")}
              hint={t("watchCompanion.runtime.hint")}
            >
              {runtime.view.status === "ready" ? (
                <Button variant="outline" onPress={removeRuntime}>
                  {t("watchCompanion.runtime.remove")}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onPress={installRuntime}
                  disabled={
                    runtime.view.status === "loading" || runtime.view.status === "unavailable"
                  }
                >
                  {t("watchCompanion.runtime.install")}
                </Button>
              )}
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      <SettingsSection title={t("watchCompanion.log.title")} testID="watch-problem-log">
        <SettingsCard>
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>{t("watchCompanion.log.hint")}</Text>
              <Text style={settingsStyles.rowHint}>
                {summary.events
                  ? t("watchCompanion.log.summary", {
                      events: summary.events,
                      size: `${Math.max(1, Math.round(summary.bytes / 1024))} KB`,
                    })
                  : t("watchCompanion.log.empty")}
              </Text>
            </View>
          </View>
          <SettingsRow label={t("watchCompanion.log.share")}>
            <Button variant="secondary" onPress={share} disabled={busy || !summary.events}>
              {t("watchCompanion.log.share")}
            </Button>
          </SettingsRow>
          <SettingsRow label={t("watchCompanion.log.clear")}>
            <Button variant="outline" onPress={clear} disabled={busy || !summary.events}>
              {t("watchCompanion.log.clear")}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
    </>
  );
}
