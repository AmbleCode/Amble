import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { BuiltExtension } from "./built-catalog";
import type { ReleasedExtension } from "./release-downloads";

export type AddonInstallState =
  | { kind: "idle" }
  | { kind: "installing" }
  | { kind: "installed" }
  | { kind: "failed"; message: string };

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || "Amble could not install this add-on. Try again.";
}

/**
 * One-click install for an add-on that has a verified published download. The selected
 * computer downloads, checksums, installs and enables it; this hook only asks and reports.
 * `supported` is false for an offline or older host, which keeps the manual download path.
 */
export function useAddonInstall({
  serverId,
  entry,
  download,
  onInstalled,
}: {
  serverId?: string;
  entry: BuiltExtension;
  download?: ReleasedExtension;
  onInstalled?: () => void;
}): { supported: boolean; state: AddonInstallState; install(): void } {
  const id = serverId?.trim() ?? "";
  const client = useHostRuntimeClient(id);
  const connected = useHostRuntimeIsConnected(id);
  // COMPAT(pluginAddonDownload): added in v0.2.0; remove gate after 2027-11-02.
  const featured = useHostFeature(id, "pluginAddonDownload");
  const supported =
    Boolean(id) &&
    connected &&
    featured &&
    client !== null &&
    Boolean(download) &&
    entry.status !== "held";
  const [state, setState] = useState<AddonInstallState>({ kind: "idle" });
  // A different add-on or computer, or an unmount, retires the pending request's outcome.
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setState({ kind: "idle" });
    return () => {
      generation.current += 1;
    };
  }, [id, entry.id]);
  const notify = useRef(onInstalled);
  notify.current = onInstalled;
  const pending = state.kind === "installing";
  const install = useCallback(() => {
    if (!supported || !client || !download || pending) return;
    const current = ++generation.current;
    setState({ kind: "installing" });
    client
      .installPluginAddon({
        id: entry.id,
        version: entry.version,
        url: download.url,
        checksumsUrl: download.checksums,
        sha256: download.sha256,
      })
      .then(
        () => {
          if (current === generation.current) {
            setState({ kind: "installed" });
            notify.current?.();
          }
          return undefined;
        },
        (error: unknown) => {
          if (current === generation.current) {
            setState({ kind: "failed", message: failureMessage(error) });
          }
          return undefined;
        },
      );
  }, [client, download, entry.id, entry.version, pending, supported]);
  return useMemo(() => ({ supported, state, install }), [install, state, supported]);
}
