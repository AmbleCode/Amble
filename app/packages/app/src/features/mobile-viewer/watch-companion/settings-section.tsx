import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SettingsAddRow,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@/components/settings";
import { Button } from "@/components/ui/button";
import { watchCompanionModule } from "./platform";
import type { NativeWatchModule, NativeWatchStatus } from "./bridge";
import { WATCH_MAX_QUICK_ASKS } from "./contract";
import { useWatchQuickAsks } from "./quick-asks";
import { summarizeWatchLog } from "./log";
import { ringWatch, useWatchRing } from "./ring";
import { useWatchLiveCallsSetting } from "./live-calls-setting";
import { useToast } from "@/contexts/toast-context";
import { confirmDialog } from "@/utils/confirm-dialog";

/** The watch's connection, what can be changed for it, and its problem log. iOS builds only. */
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

  const liveCalls = useWatchLiveCallsSetting((state) => state.enabled);
  const setLiveCalls = useWatchLiveCallsSetting((state) => state.setEnabled);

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

  const summary = useMemo(() => summarizeWatchLog(log), [log]);
  let connection = t("watchCompanion.connection.notNearby");
  if (status?.supported === false) connection = t("watchCompanion.status.unavailable");
  else if (status && !status.paired) connection = t("watchCompanion.connection.noWatch");
  else if (status && !status.installed) connection = t("watchCompanion.connection.installApp");
  else if (status?.reachable) connection = t("watchCompanion.connection.connected");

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
          {/* Nothing is claimed until the phone has answered. */}
          {status ? <SettingsRow label={connection} /> : null}
          <SettingsSwitch
            label={t("watchCompanion.capabilities.liveCalls")}
            value={liveCalls}
            onValueChange={setLiveCalls}
            testID="watch-live-calls"
          />
        </SettingsCard>
      </SettingsSection>
      <QuickAsksSection />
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
      {summary.events ? (
        <SettingsSection title={t("watchCompanion.log.title")} testID="watch-problem-log">
          <SettingsCard>
            <SettingsRow label={t("watchCompanion.log.share")}>
              <Button variant="secondary" onPress={share} disabled={busy}>
                {t("watchCompanion.log.share")}
              </Button>
            </SettingsRow>
            <SettingsRow label={t("watchCompanion.log.clear")}>
              <Button variant="outline" onPress={clear} disabled={busy}>
                {t("watchCompanion.log.clear")}
              </Button>
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}
    </>
  );
}
