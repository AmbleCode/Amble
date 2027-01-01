import { useCallback, useEffect, useMemo, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { isNative } from "@/constants/platform";
import { confirmDialog } from "@/utils/confirm-dialog";
import { installCompanionApp } from "../extensions/companion-app";
import type { PluginDirectoryEntry } from "./model";
import {
  directoryInstallationUnavailable,
  installedDirectoryIds,
  runDirectoryInstallation,
} from "./installation";

interface DirectoryInstaller {
  installPluginSource(input: PluginDirectoryEntry["installInput"]): Promise<PluginListItem>;
}

interface DirectoryInstallationOptions {
  serverId: string;
  client: DirectoryInstaller | null;
  connected: boolean;
  supported: boolean;
  sourceSupported: boolean;
  config: { pluginsEnabled?: boolean } | null;
  plugins: readonly PluginListItem[] | undefined;
  /** The entries whose installed state this reports. */
  entries: readonly PluginDirectoryEntry[];
  busy: boolean;
  onStart(): void;
  onInstalled(plugin: PluginListItem): Promise<void>;
  onError(error: unknown): void;
}

/** The injected host retains source preparation, execution and permission authority. */
export function useDirectoryInstallation(options: DirectoryInstallationOptions) {
  const { serverId, client, connected, supported, sourceSupported } = options;
  const pluginsEnabled = options.config?.pluginsEnabled === true;
  const scope = useMemo(
    () => ({ serverId, client, connected, supported, sourceSupported, pluginsEnabled }),
    [serverId, client, connected, supported, sourceSupported, pluginsEnabled],
  );
  const current = useRef(scope);
  current.current = scope;
  const mounted = useRef(true);
  const submitting = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isCurrent = useCallback(
    (expected: typeof scope) => mounted.current && current.current === expected,
    [],
  );
  const installedIds = useMemo(
    () => installedDirectoryIds(options.entries, options.plugins ?? []),
    [options.entries, options.plugins],
  );
  const unavailable =
    directoryInstallationUnavailable({
      native: isNative,
      connected,
      supported,
      sourceSupported,
      pluginsEnabled,
    }) ?? undefined;
  const mutation = useMutation({
    mutationFn: async ({ entry, owner }: { entry: PluginDirectoryEntry; owner: typeof scope }) => {
      const selectedClient = owner.client;
      if (!selectedClient) return null;
      return runDirectoryInstallation(entry, {
        isCurrent: () =>
          isCurrent(owner) &&
          directoryInstallationUnavailable({ native: isNative, ...owner }) === null,
        confirm: () =>
          confirmDialog({
            title: `Install ${entry.name}?`,
            message: `Install version ${entry.version} by ${entry.author.name} on this computer. Plugin code can access this computer and runs inside connected Amble clients. ${entry.verification.status === "runtime-smoke-passed" ? "Only the recorded runtime smoke check has passed." : "Runtime behavior has not been verified."}`,
            confirmLabel: "Install plugin",
          }),
        install: (input) => selectedClient.installPluginSource(input),
      });
    },
    onSuccess: async (installed, operation) => {
      if (installed) void installCompanionApp(installed.id);
      if (installed && isCurrent(operation.owner)) await options.onInstalled(installed);
    },
    onError: (error, operation) => {
      if (isCurrent(operation.owner)) options.onError(error);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const install = useCallback(
    (entry: PluginDirectoryEntry) => {
      if (options.busy || submitting.current || unavailable || installedIds.includes(entry.id))
        return;
      submitting.current = true;
      options.onStart();
      mutation.mutate({ entry, owner: scope });
    },
    [options, unavailable, installedIds, mutation, scope],
  );
  return { install, unavailable, installedIds, busy: mutation.isPending || options.busy };
}
