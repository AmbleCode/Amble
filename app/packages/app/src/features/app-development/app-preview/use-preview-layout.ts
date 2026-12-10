import { useEffect, useMemo, useState } from "react";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useWorkspace, useWorkspaceDirectory } from "@/stores/session-store-hooks";
import type { PreviewLayout } from "./unified-preview-state";
import {
  detectPreviewLayout,
  hasNativeAppDependencies,
  hasNativeProjectEntries,
} from "./preview-layout";

export interface DetectedPreviewLayout {
  /** Null while the manifest is unread, so the caller can hold a stable frame. */
  layout: PreviewLayout | null;
  hasScript: boolean;
  hasNative: boolean;
}

/**
 * The layout a project gets before anyone chooses one. The manifest read is
 * cancelled on a host, project or directory change, so a late reply never applies
 * to a newly selected workspace.
 */
export function useDetectedPreviewLayout({
  serverId,
  workspaceId,
  enabled = true,
}: {
  serverId: string;
  workspaceId: string;
  enabled?: boolean;
}): DetectedPreviewLayout {
  const client = useHostRuntimeClient(serverId);
  const workspace = useWorkspace(serverId, workspaceId);
  const directory = useWorkspaceDirectory(serverId, workspaceId);
  const hasScript = useMemo(
    () => (workspace?.scripts ?? []).some((script) => script.type === "service"),
    [workspace?.scripts],
  );
  const identity = JSON.stringify([serverId, workspaceId, workspace?.projectId, directory]);
  const [result, setResult] = useState<{ identity: string; hasNative: boolean } | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!enabled || !client || !directory) return;
    const detect = async () => {
      const declared = await client.readFile(directory, "package.json").then(
        (manifest) => hasNativeAppDependencies(manifest.bytes),
        () => false,
      );
      if (declared) return true;
      // An Xcode or Gradle project has no package.json to declare itself.
      return client.listDirectory(directory, ".").then(
        (listing) => hasNativeProjectEntries(listing.entries.map((entry) => entry.name)),
        () => false,
      );
    };
    void detect().then((hasNative) => {
      if (!cancelled) setResult({ identity, hasNative });
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [client, directory, enabled, identity]);
  const loaded = Boolean(enabled && client && result?.identity === identity);
  const hasNative = loaded && Boolean(result?.hasNative);
  return {
    layout: loaded ? detectPreviewLayout({ hasScript, hasNative }) : null,
    hasScript,
    hasNative,
  };
}
