import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StyleSheet } from "react-native-unistyles";
import {
  SidebarCallout,
  SidebarCalloutDescriptionText,
  type SidebarCalloutAction,
} from "@/components/sidebar-callout";
import { useHosts, useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { confirmDialog } from "@/utils/confirm-dialog";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { CliUpdateProgress } from "./update-progress";
import { useCliUpdate } from "./use-cli-update";
import { cliUpdatePresentation, confirmationMessage, noticeKey } from "./presentation";

const STORAGE_KEY = "amble.cli-update-notice.dismissed.v1";

export function SidebarCliUpdateNotice() {
  const hosts = useHosts();
  const activeWorkspace = useActiveWorkspaceSelection();
  const serverId =
    hosts.find((host) => host.serverId === activeWorkspace?.serverId)?.serverId ??
    hosts[0]?.serverId ??
    "";
  return serverId ? <HostCliUpdateNotice key={serverId} serverId={serverId} /> : null;
}

function HostCliUpdateNotice({ serverId }: { serverId: string }) {
  const panelActive = useRetainedPanelActive();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "providerInstallation");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const { refresh } = useProvidersSnapshot(serverId, { enabled: false });
  const active = panelActive && connected && supported && canManage && Boolean(client);
  const { snapshot, selected, job, error, requesting, cancelling, mutate, clearSelection } =
    useCliUpdate({
      active,
      client,
      serverId,
      refresh,
    });
  const [dismissed, setDismissed] = useState<ReadonlySet<string> | null>(null);
  const review = useRef(false);
  const notice = cliUpdatePresentation({
    snapshot,
    selected,
    job,
    dismissed,
    serverId,
    requesting,
    cancelling,
    error,
  });
  const recipe = notice?.recipe;
  const busy = notice?.busy === true;
  const scope = useRef({ active, client, recipe });
  scope.current = { active, client, recipe };

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (!current) return;
        const parsed: unknown = stored ? JSON.parse(stored) : [];
        setDismissed(
          new Set(
            Array.isArray(parsed)
              ? parsed.filter((item): item is string => typeof item === "string")
              : [],
          ),
        );
      } catch {
        if (current) setDismissed(new Set());
      }
    };
    void load();
    return () => {
      current = false;
      scope.current = { active: false, client: null, recipe: undefined };
    };
  }, []);

  const update = useCallback(async () => {
    if (!recipe || !client || !active || requesting || review.current) return;
    review.current = true;
    try {
      const accepted = await confirmDialog({
        title: `Update ${recipe.label}?`,
        message: confirmationMessage(recipe),
        confirmLabel: "Update now",
      });
      if (
        accepted &&
        scope.current.active &&
        scope.current.client === client &&
        scope.current.recipe &&
        noticeKey(serverId, scope.current.recipe) === noticeKey(serverId, recipe)
      )
        await mutate(recipe);
    } finally {
      review.current = false;
    }
  }, [active, client, mutate, recipe, requesting, serverId]);

  const cancel = useCallback(() => {
    if (recipe && notice?.canCancel) void mutate(recipe, true);
  }, [notice?.canCancel, mutate, recipe]);
  const dismiss = useCallback(() => {
    if (!recipe) return;
    const next = new Set(dismissed ?? []);
    next.add(noticeKey(serverId, recipe));
    setDismissed(next);
    clearSelection();
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...next])).catch(() => {});
  }, [clearSelection, dismissed, recipe, serverId]);
  const handleUpdate = useCallback(() => void update(), [update]);
  const actions = useMemo<SidebarCalloutAction[]>(() => {
    if (busy) return notice?.canCancel ? [{ label: "Cancel", onPress: cancel }] : [];
    return notice?.success ? [] : [{ label: "Update now", onPress: handleUpdate }];
  }, [busy, cancel, notice?.canCancel, handleUpdate, notice?.success]);

  if (!active || !dismissed || !notice) return null;
  return (
    <View style={styles.slot}>
      <SidebarCallout
        title={notice.title}
        variant={notice.variant}
        description={
          <>
            <SidebarCalloutDescriptionText>{notice.message}</SidebarCalloutDescriptionText>
            {busy ? <CliUpdateProgress label={`Updating ${notice.recipe.label}`} /> : null}
          </>
        }
        actions={actions}
        onDismiss={busy ? undefined : dismiss}
        testID="sidebar-cli-update-notice"
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  slot: { paddingHorizontal: theme.spacing[3], paddingBottom: theme.spacing[2] },
}));
