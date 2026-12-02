import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { useHostRuntimeClient } from "@/runtime/host-runtime";
import { router } from "expo-router";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { useHostApps } from "@/features/remote-desktop/host-apps";
import { inspectProjectTools, openProjectTool, type ProjectToolContext } from "./model";
import { useProjectToolPreferences } from "./store";
import {
  browsedProjectToolChoice,
  projectToolChoices,
  registerProjectToolChoice,
  type ProjectToolChoice,
} from "./discovery";

type Client = NonNullable<ReturnType<typeof useHostRuntimeClient>>;
interface Catalog {
  sources: StreamSource[];
  context: ProjectToolContext;
  warning: boolean;
}
interface ControllerInput {
  initialApplication?: HostApp;
  onClose?(): void;
  serverId: string;
  workspaceId: string;
  client: Client | null;
  enabled: boolean;
  projectId: string;
  root: string;
  documentSupported: boolean;
  discoverySupported: boolean;
  blocked: boolean;
  onOpenNative(source: StreamSource, focus: boolean): void;
}
const EMPTY: ProjectToolContext = { files: [], unity: false, truncated: false };
const EMPTY_APPS: HostApp[] = [];
function useProjectToolCatalog(client: Client | null, root: string, enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ client: Client; snapshot: Catalog } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const latest = useRef({ client, enabled });
  latest.current = { client, enabled };
  const retry = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    if (!enabled || !client) {
      setState(null);
      return;
    }
    const requestClient = client;
    async function load() {
      const [apps, context] = await Promise.allSettled([
        requestClient.listStreamApps(),
        inspectProjectTools((path) => requestClient.listDirectory(root, path), controller.signal),
      ]);
      if (
        controller.signal.aborted ||
        !latest.current.enabled ||
        latest.current.client !== requestClient
      )
        return;
      if (apps.status === "rejected") {
        setLoadError(true);
        return;
      }
      setState({
        client: requestClient,
        snapshot: {
          sources: apps.value.sources,
          context: context.status === "fulfilled" ? context.value : EMPTY,
          warning: context.status === "rejected",
        },
      });
    }
    void load();
    return () => controller.abort();
  }, [client, root, revision, enabled]);
  const snapshot = enabled && state?.client === client ? (state?.snapshot ?? null) : null;
  const includeSource = useCallback(
    (source: StreamSource) => {
      if (!enabled) return;
      setState((previous) =>
        previous?.client === client
          ? {
              ...previous,
              snapshot: {
                ...previous.snapshot,
                sources: [
                  ...previous.snapshot.sources.filter((item) => item.sourceId !== source.sourceId),
                  source,
                ],
              },
            }
          : previous,
      );
    },
    [client, enabled],
  );
  return { snapshot, loadError, retry, includeSource };
}
function selectedFiles(
  selected: ProjectToolChoice | undefined,
  context: ProjectToolContext,
): string[] {
  if (!selected || selected.target !== "file") return [];
  return selected.files.length ? selected.files : context.files;
}
function launchEligibility(
  choice: ProjectToolChoice | undefined,
  selectedFile: string,
  documentSupported: boolean,
) {
  const source = choice?.kind === "saved" ? choice.source : undefined;
  const needsFile = choice?.target === "file" && !selectedFile;
  const unsupported =
    choice?.target !== undefined &&
    (!documentSupported || (source !== undefined && !source.documentLaunchAvailable));
  const unavailable = source?.available === false && !source.launchAvailable;
  let guidance = "";
  if (unsupported)
    guidance =
      "This project can't be opened here. Check the computer's connection or its saved launch profile.";
  else if (needsFile) guidance = "Choose a project document to continue.";
  else if (unavailable)
    guidance = "Open this application on the computer or update its saved launch target.";
  return {
    disabled: !choice || needsFile || unsupported || unavailable,
    guidance,
    alert: unsupported,
  };
}
function launchError(cause: unknown): string {
  if (cause instanceof Error && cause.message === "PROJECT_TOOL_SETUP_UNCONFIRMED")
    return "The application was added, but its project launch is not ready. Refresh applications before retrying. (PROJECT_TOOL_SETUP_UNCONFIRMED)";
  if (cause instanceof Error && cause.message === "PROJECT_TOOL_LAUNCH_UNCONFIRMED")
    return "Open was sent, but an app window could not be confirmed. Check the application before retrying. (PROJECT_TOOL_LAUNCH_UNCONFIRMED)";
  const code =
    cause instanceof Error && /^STREAM_[A-Z_]+$/.test(cause.message)
      ? cause.message
      : "PROJECT_TOOL_OPEN_FAILED";
  if (code === "STREAM_ACCESS_DENIED")
    return `Access to this application was denied. Review your access and its saved launch settings. (${code})`;
  if (code === "STREAM_REVOKED")
    return `Access to this application was revoked. Review your access and its saved launch settings. (${code})`;
  return `Could not confirm the application opened. Check it on the computer before retrying. Review its saved launch settings if needed. (${code})`;
}
function registrationError(cause: unknown): string {
  if (cause instanceof Error && cause.message === "PROJECT_TOOL_SETUP_UNCONFIRMED")
    return launchError(cause);
  const code =
    cause instanceof Error && /^STREAM_[A-Z_]+$/.test(cause.message)
      ? cause.message
      : "PROJECT_TOOL_ADD_FAILED";
  return `Could not add this application to the project’s Remote Desktop apps. Check your access and saved applications before retrying. (${code})`;
}
function waitForApplication(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new Error("PROJECT_TOOLS_CANCELLED"));
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(new Error("PROJECT_TOOLS_CANCELLED"));
    };
    const finish = () => {
      signal.removeEventListener("abort", cancel);
      resolve();
    };
    const timer = setTimeout(finish, 1000);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
function useProjectToolLaunch(
  input: ControllerInput,
  choice: ProjectToolChoice | undefined,
  selectedFile: string,
  onComplete: () => void,
  onConfirmed: (choice: ProjectToolChoice) => void,
  onRegistered: (choice: ProjectToolChoice, source: StreamSource) => void,
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
  }, []);
  const clearError = useCallback(() => {
    setError("");
    setNotice("");
  }, []);
  const {
    client,
    projectId,
    workspaceId,
    documentSupported,
    discoverySupported,
    blocked,
    onOpenNative,
    enabled,
  } = input;
  const latest = useRef({ client, enabled, blocked, documentSupported, discoverySupported });
  latest.current = { client, enabled, blocked, documentSupported, discoverySupported };
  useEffect(() => {
    cancel();
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [client, enabled, blocked, documentSupported, discoverySupported, cancel]);
  const run = useCallback(
    async (openAfterAdding: boolean) => {
      if (!choice || !client || !enabled || pending.current || blocked) return;
      if (!openAfterAdding && choice.kind !== "installed") return;
      if (choice.kind === "installed" && (!discoverySupported || !documentSupported)) return;
      const controller = new AbortController();
      pending.current = controller;
      const current = () =>
        pending.current === controller &&
        !controller.signal.aborted &&
        latest.current.client === client &&
        latest.current.enabled &&
        !latest.current.blocked &&
        latest.current.documentSupported === documentSupported &&
        latest.current.discoverySupported === discoverySupported;
      const assertCurrent = () => {
        if (!current()) throw new Error("PROJECT_TOOLS_CANCELLED");
      };
      setBusy(true);
      setError("");
      setNotice("");
      try {
        onConfirmed(choice);
        const source = await registerProjectToolChoice(choice, projectId, controller.signal, {
          register: (appId, selectedProjectId, options) => {
            assertCurrent();
            return options
              ? client.registerProjectToolApp(appId, selectedProjectId, options)
              : client.registerProjectToolApp(appId, selectedProjectId);
          },
          list: () => {
            assertCurrent();
            return client.listStreamApps();
          },
          now: Date.now,
          wait: waitForApplication,
        });
        assertCurrent();
        if (choice.kind === "installed") onRegistered(choice, source);
        if (!openAfterAdding) {
          setNotice("Added to this project’s Remote Desktop apps.");
          return;
        }
        await openProjectTool({
          source,
          projectId,
          workspaceId,
          relativePath: selectedFile || undefined,
          documentSupported,
          signal: controller.signal,
          ports: {
            launch: (id, document) => {
              assertCurrent();
              return client.launchStreamApp(id, document);
            },
            list: () => {
              assertCurrent();
              return client.listStreamApps();
            },
            now: Date.now,
            wait: waitForApplication,
            open: (opened) => {
              if (current()) {
                onOpenNative(opened, true);
                onComplete();
              }
            },
          },
        });
      } catch (cause) {
        if (current()) setError(openAfterAdding ? launchError(cause) : registrationError(cause));
      } finally {
        if (current()) {
          pending.current = null;
          setBusy(false);
        }
      }
    },
    [
      choice,
      blocked,
      projectId,
      workspaceId,
      selectedFile,
      documentSupported,
      discoverySupported,
      client,
      onOpenNative,
      onComplete,
      onConfirmed,
      onRegistered,
      enabled,
    ],
  );
  const launch = useCallback(() => {
    void run(true);
  }, [run]);
  const add = useCallback(() => {
    void run(false);
  }, [run]);
  return { busy, error, notice, launch, add, cancel, clearError };
}
export function useProjectToolsController(input: ControllerInput) {
  const {
    serverId,
    projectId,
    client,
    root,
    blocked,
    documentSupported,
    discoverySupported,
    enabled,
  } = input;
  const key = JSON.stringify([serverId, projectId]);
  const preference = useProjectToolPreferences((state) => state.byProject[key]);
  const catalog = useProjectToolCatalog(client, root, enabled);
  const { retry: retryCatalog, includeSource } = catalog;
  const installed = useHostApps(serverId, enabled && discoverySupported && documentSupported);
  const { reload: reloadInstalled } = installed;
  const installedApps =
    installed.state.status === "loaded" && installed.state.supported
      ? installed.state.apps
      : EMPTY_APPS;
  const [visible, setVisible] = useState(false);
  const [selectedId, setSelectedId] = useState(
    input.initialApplication ? `installed:${input.initialApplication.id}` : "",
  );
  const [browsedApp, setBrowsedApp] = useState<HostApp | null>(input.initialApplication ?? null);
  const [browseError, setBrowseError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const candidates = useMemo(() => {
    const choices = projectToolChoices(
      catalog.snapshot?.sources ?? [],
      installedApps,
      catalog.snapshot?.context ?? EMPTY,
      projectId,
      preference?.preferred,
    );
    const browsed = browsedApp
      ? browsedProjectToolChoice(browsedApp, catalog.snapshot?.context ?? EMPTY)
      : null;
    if (browsed && !choices.some((choice) => choice.id === browsed.id)) choices.push(browsed);
    return choices;
  }, [catalog.snapshot, installedApps, projectId, preference?.preferred, browsedApp]);
  const suggestion = candidates.find((candidate) => candidate.score > 0);
  const selected =
    candidates.find((candidate) => candidate.id === selectedId) ?? suggestion ?? candidates[0];
  const files = selectedFiles(selected, catalog.snapshot?.context ?? EMPTY);
  const selectedFile =
    (selected ? drafts[selected.id] : undefined) ?? (files.length === 1 ? files[0]! : "");
  const { onClose } = input;
  const finish = useCallback(() => {
    setVisible(false);
    onClose?.();
  }, [onClose]);
  const confirmed = useCallback(
    (choice: ProjectToolChoice) => useProjectToolPreferences.getState().remember(key, choice.id),
    [key],
  );
  const registered = useCallback(
    (choice: ProjectToolChoice, source: StreamSource) => {
      useProjectToolPreferences.getState().remember(key, source.sourceId);
      includeSource(source);
      if (choice.kind === "installed") setBrowsedApp(null);
      setDrafts((previous) => ({ ...previous, [source.sourceId]: selectedFile }));
      setSelectedId(source.sourceId);
      retryCatalog();
    },
    [retryCatalog, includeSource, key, selectedFile],
  );
  const action = useProjectToolLaunch(input, selected, selectedFile, finish, confirmed, registered);
  const { cancel, clearError } = action;
  const show = useCallback(() => {
    if (selected) setSelectedId(selected.id);
    setVisible(true);
  }, [selected]);
  const close = useCallback(() => {
    cancel();
    finish();
  }, [cancel, finish]);
  const choose = useCallback(
    (id: string) => {
      setSelectedId(id);
      setBrowseError("");
      clearError();
    },
    [clearError],
  );
  const browseSelect = useCallback(
    (app: HostApp) => {
      if (!enabled || !discoverySupported || action.busy) return;
      const choice = browsedProjectToolChoice(app, catalog.snapshot?.context ?? EMPTY);
      if (!choice) {
        setBrowseError(
          "This application needs a custom launch target. Use Manage applications to configure it. (PROJECT_TOOL_SETUP_REQUIRED)",
        );
        return;
      }
      setBrowseError("");
      setBrowsedApp(app);
      setSelectedId(choice.id);
      clearError();
    },
    [enabled, discoverySupported, action.busy, catalog.snapshot, clearError],
  );
  const changeFile = useCallback(
    (path: string) => {
      if (selected) {
        setSelectedId(selected.id);
        setDrafts((current) => ({ ...current, [selected.id]: path }));
      }
      clearError();
    },
    [selected, clearError],
  );
  const remember = useCallback(() => {
    if (selected) useProjectToolPreferences.getState().remember(key, selected.id);
  }, [key, selected]);
  const dismiss = useCallback(() => {
    if (suggestion) useProjectToolPreferences.getState().dismiss(key, suggestion.id);
    close();
  }, [key, suggestion, close]);
  const manage = useCallback(() => {
    close();
    router.push(buildSettingsHostSectionRoute(serverId, "remote-desktop"));
  }, [close, serverId]);
  const eligibility = launchEligibility(selected, selectedFile, documentSupported);
  const showSuggestion = suggestion && preference?.dismissed !== suggestion.id;
  const retry = useCallback(() => {
    retryCatalog();
    void reloadInstalled();
  }, [retryCatalog, reloadInstalled]);
  return {
    ...catalog,
    retry,
    installedState: installed.state,
    browseError,
    discoverySupported,
    ...action,
    candidates,
    selected,
    files,
    selectedFile,
    preference,
    eligibility,
    visible,
    blocked,
    show,
    close,
    choose,
    browseSelect,
    changeFile,
    remember,
    dismiss,
    manage,
    entryLabel: showSuggestion ? `Open in ${suggestion.title}…` : "Open project in…",
  };
}
export type ProjectToolsController = ReturnType<typeof useProjectToolsController>;
