import { useCallback, useEffect, useMemo, useState } from "react";
import { useIsFocused } from "expo-router/react-navigation";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useAppSettings } from "@/hooks/use-settings";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { comparisonAccess, comparisonEntry } from "./model";
import { COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED } from "./availability";
import { comparisonStoragePrefix } from "./storage";
import { canReadComparisons } from "./runtime";

export function ComparisonMenuItem({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { settings } = useAppSettings();
  const runtime = useHostRuntimeSnapshot(serverId);
  const session = useSessionStore((state) => state.sessions[serverId]);
  const workspace = session?.workspaces.get(workspaceId);
  const focused = useIsFocused();
  const [savedScope, setSavedScope] = useState<string | null>(null);
  const allowed = comparisonAccess({
    connected: runtime?.connectionStatus === "online" && !runtime.authFailureReason,
    workspacePresent: Boolean(workspace && !workspace.archivingAt),
    projectPresent: Boolean(workspace?.projectId && session?.projects.has(workspace.projectId)),
    permissions: session?.serverInfo?.permissions,
    features: session?.serverInfo?.features,
  });
  const projectId = workspace?.projectId;
  const cwd = workspace?.workspaceDirectory;
  const scope = useMemo(
    () => (projectId && cwd ? { serverId, workspaceId, projectId, cwd } : null),
    [serverId, workspaceId, projectId, cwd],
  );
  const prefix = scope ? comparisonStoragePrefix(scope) : null;
  useEffect(() => {
    if (!focused || !allowed || !prefix || !scope) return;
    let current = true;
    void AsyncStorage.getAllKeys()
      .then((keys) => {
        if (current && canReadComparisons(scope))
          setSavedScope(keys.some((key) => key.startsWith(`${prefix}record:`)) ? prefix : null);
        return undefined;
      })
      .catch(() => {
        if (current) setSavedScope(null);
      });
    return () => {
      current = false;
    };
  }, [focused, allowed, prefix, scope, runtime?.connectionEpoch]);
  const entry = comparisonEntry(
    settings.compareImplementationsEnabled,
    savedScope === prefix && prefix !== null,
    allowed,
  );
  const open = useCallback(
    () =>
      router.push({
        pathname: "/h/[serverId]/compare-implementations",
        params: { serverId, workspaceId },
      }),
    [router, serverId, workspaceId],
  );
  if (!COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED || !entry) return null;
  return (
    <DropdownMenuItem testID="workspace-header-compare-implementations" onSelect={open}>
      {t(
        entry === "start"
          ? "compareImplementations.startEntry"
          : "compareImplementations.savedEntry",
      )}
    </DropdownMenuItem>
  );
}
