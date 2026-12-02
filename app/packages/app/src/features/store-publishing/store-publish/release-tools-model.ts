import {
  FastlaneActionParametersSchema,
  type FastlaneActionId,
  type FastlaneActionParameters,
  type ScreenshotScaffoldId,
  type StoreActionCatalogEntry,
  type StorePlatform,
  type StoreProjectCodeConsent,
} from "@getpaseo/protocol/store-submission";
import { storePublishToolsToolkitResources } from "@/i18n/resources/store-publish-tools-toolkit";
import type { ToolRunGuard } from "./release-tools-recovery";

interface ToolkitTree {
  [key: string]: string | ToolkitTree;
}
export type ToolkitText = (path: string, params?: Record<string, string | number>) => string;

const ENGLISH_TOOLKIT: ToolkitTree = storePublishToolsToolkitResources.en.toolkit;

/** English copy for model state and tests; screens translate it again with `localizeToolMessage`. */
export const englishToolkitText: ToolkitText = (path, params) => {
  let node: string | ToolkitTree | undefined = ENGLISH_TOOLKIT;
  for (const part of path.split(".")) node = typeof node === "object" ? node[part] : undefined;
  if (typeof node !== "string") return path;
  return node.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params?.[name] ?? ""));
};

const MESSAGE_PATHS = new Map<string, string>(
  Object.entries(ENGLISH_TOOLKIT.messages as ToolkitTree).map(([key, text]) => [
    text as string,
    `messages.${key}`,
  ]),
);

/** Model messages are stable English strings; map a known one to its translation, else keep it. */
export function localizeToolMessage(text: string, translate: ToolkitText): string {
  const path = MESSAGE_PATHS.get(text);
  return path ? translate(path) : text;
}

const modelText = (key: string) => englishToolkitText(`messages.${key}`);

export interface ToolResult {
  status: "completed" | "failed" | "unknown";
  message: string;
  value: string;
  code?: string;
}
export interface ToolDraft {
  track: NonNullable<FastlaneActionParameters["track"]>;
  releaseStatus: NonNullable<FastlaneActionParameters["releaseStatus"]>;
  options: Record<string, unknown>;
}
export interface ToolScaffold {
  id: ScreenshotScaffoldId;
  label: string;
  path: string;
  exists: boolean;
  content?: string;
  unmet?: string;
}
export interface ReleaseToolsClient {
  listStoreActions(input: { cwd: string; catalogVersion: 2; allowProjectCode?: true }): Promise<{
    actions: StoreActionCatalogEntry[];
    configurationExecutionRequired?: boolean;
    projectCodeConsent?: StoreProjectCodeConsent;
  }>;
  grantStoreProjectCodeConsent(input: { cwd: string; configHash: string }): Promise<{
    status: "saved" | "stale" | "failed";
    configHash: string | null;
    message: string;
  }>;
  inspectScreenshotScaffolds(input: { cwd: string }): Promise<{ items: ToolScaffold[] }>;
  runStoreAction(input: {
    cwd: string;
    target: "mobile";
    actionId: FastlaneActionId;
    parameters?: FastlaneActionParameters;
  }): Promise<{
    status: string;
    message: string;
    value?: string;
    code?: string;
    nextStep?: string;
  }>;
  writeScreenshotScaffold(input: {
    cwd: string;
    scaffoldId: ScreenshotScaffoldId;
  }): Promise<{ status: string; message: string }>;
  saveStoreSigningCredential(input: {
    cwd: string;
    kind: "signing-repo" | "match-password";
    credential: string;
  }): Promise<{ status: string; message: string }>;
}
export interface ReleaseToolsState {
  catalog: StoreActionCatalogEntry[] | null;
  scaffolds: ToolScaffold[];
  projectCodeConsent: StoreProjectCodeConsent | null;
  consentBusy: boolean;
  consentMessage: string;
  loading: boolean;
  runningId: FastlaneActionId | null;
  writing: boolean;
  saving: boolean;
  connected: boolean;
  drafts: Partial<Record<FastlaneActionId, ToolDraft>>;
  results: Partial<Record<FastlaneActionId, ToolResult>>;
  pendingRuns: Partial<Record<FastlaneActionId, boolean>>;
  scaffoldResults: Partial<Record<ScreenshotScaffoldId, string>>;
  signingRepo: string;
  signingPassword: string;
  signingMessage: string;
  signingRepoRevision: number;
  signingPasswordRevision: number;
  message: string;
  activeGroup: string | null;
  expandedId: FastlaneActionId | null;
}

export const EMPTY_TOOL_DRAFT: ToolDraft = {
  track: "internal",
  releaseStatus: "draft",
  options: {},
};

/** Validates exactly the draft displayed, including list bounds from the wire contract. */
export function toolParameters(
  names: readonly (keyof FastlaneActionParameters)[],
  draft: ToolDraft,
  platform: StorePlatform,
): { parameters: FastlaneActionParameters; error: string | null } {
  const parameters: Record<string, unknown> = {};
  for (const name of names) {
    let value = draft.options[name];
    if (name === "track") value = draft.track;
    if (name === "releaseStatus") value = draft.releaseStatus;
    if (name === "screenshotPlatform") value = platform;
    if (value !== undefined) parameters[name] = value;
  }
  const parsed = FastlaneActionParametersSchema.safeParse(parameters);
  if (!parsed.success)
    return {
      parameters: {},
      error: modelText("optionsTooLong"),
    };
  if (
    parsed.data.locales?.some((locale) => !/^[a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]{2,8})*$/.test(locale))
  )
    return {
      parameters: {},
      error: modelText("localeCodes"),
    };
  if (
    parsed.data.devices?.some((device) =>
      ["\r", "\n", String.fromCharCode(0)].some((character) => device.includes(character)),
    )
  )
    return { parameters: {}, error: modelText("simulatorNames") };
  if (names.includes("groups") && parsed.data.groups?.length && !parsed.data.changelog?.trim())
    return {
      parameters: {},
      error: modelText("whatToTest"),
    };
  if (parsed.data.uploadMetadata && parsed.data.changelog)
    return {
      parameters: {},
      error: modelText("metadataChangelog"),
    };
  return { parameters: parsed.data, error: null };
}

/** All failure copy is Amble-owned. Older host responses never expose process output. */
export function toolFailureMessage(id: FastlaneActionId, code?: string, nextStep?: string): string {
  if (
    (code === "STORE_SUBMISSION_NOT_READY" || code === "STORE_ACTION_MISSING_REQUIREMENT") &&
    nextStep
  )
    return nextStep;
  if (code === "STORE_PROJECT_LANE_PRESENT") return modelText("projectLane");
  if (code === "STORE_FASTLANE_MISSING") return modelText("fastlaneMissing");
  if (code === "STORE_ACTION_MISSING_PARAMETER" || code === "STORE_ACTION_UNDECLARED_PARAMETER")
    return modelText("hostRejected");
  if (id === "ios.snapshot") return modelText("iosSnapshot");
  if (id === "android.screengrab") return modelText("androidScreengrab");
  if (id === "screenshots.frame") return modelText("frame");
  if (
    id.includes("latest_") ||
    id.includes("track_version") ||
    id.includes("validate_") ||
    id === "ios.precheck"
  )
    return modelText("check");
  if (["ios.match", "ios.cert", "ios.sigh", "ios.pem"].includes(id))
    return modelText("signingTool");
  return modelText("upload");
}

export function createReleaseToolsModel(cwd: string, recovery?: ToolRunGuard) {
  let client: ReleaseToolsClient | null = null;
  let staticInspectionSupported = true;
  let consentSupported = false;
  let visible = false;
  let revision = 0;
  let disposed = false;
  let mutation = false;
  let inspection = 0;
  const listeners = new Set<() => void>();
  let state: ReleaseToolsState = {
    catalog: null,
    scaffolds: [],
    projectCodeConsent: null,
    consentBusy: false,
    consentMessage: "",
    loading: true,
    runningId: null,
    writing: false,
    saving: false,
    connected: false,
    drafts: {},
    results: Object.fromEntries(
      (recovery?.pending() ?? []).map((id) => [
        id,
        {
          status: "unknown",
          message: modelText("unconfirmedRun"),
          value: "",
        },
      ]),
    ),
    pendingRuns: Object.fromEntries(
      (recovery?.pending() ?? []).map((id) => [id, recovery?.isRunning(id)]),
    ),
    scaffoldResults: {},
    signingRepo: "",
    signingPassword: "",
    signingMessage: "",
    signingRepoRevision: 0,
    signingPasswordRevision: 0,
    message: "",
    activeGroup: null,
    expandedId: null,
  };
  const publish = (patch: Partial<ReleaseToolsState>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  let unsubscribeRecovery: (() => void) | undefined;
  const subscribeRecovery = () => {
    if (unsubscribeRecovery || !recovery) return;
    unsubscribeRecovery = recovery.subscribe(() => {
      const pending = recovery.pending();
      const results = { ...state.results };
      for (const id of pending)
        if (state.runningId !== id)
          results[id] = {
            status: "unknown",
            message: modelText("unconfirmedRun"),
            value: "",
          };
      for (const id of Object.keys(results) as FastlaneActionId[])
        if (results[id]?.status === "unknown" && !pending.includes(id)) delete results[id];
      publish({
        results,
        pendingRuns: Object.fromEntries(pending.map((id) => [id, recovery.isRunning(id)])),
      });
    });
  };
  const defaultAllowProjectCode = () =>
    visible && (!staticInspectionSupported || !consentSupported);
  const refresh = async (allowProjectCode = defaultAllowProjectCode()) => {
    if (!client || disposed) return;
    const attempt = ++inspection;
    if (!staticInspectionSupported && !allowProjectCode) {
      publish({ loading: false, catalog: null, message: "" });
      return;
    }
    const currentClient = client;
    const currentRevision = revision;
    publish({ loading: true, message: "" });
    const [catalog, scaffolds] = await Promise.allSettled([
      currentClient.listStoreActions({
        cwd,
        catalogVersion: 2,
        ...(allowProjectCode ? { allowProjectCode: true as const } : {}),
      }),
      currentClient.inspectScreenshotScaffolds({ cwd }),
    ]);
    if (disposed || revision !== currentRevision || attempt !== inspection) return;
    const consent =
      catalog.status === "fulfilled" ? (catalog.value.projectCodeConsent ?? null) : null;
    publish({
      loading: false,
      catalog: catalog.status === "fulfilled" ? catalog.value.actions : null,
      scaffolds: scaffolds.status === "fulfilled" ? scaffolds.value.items : state.scaffolds,
      projectCodeConsent: consent,
      message:
        catalog.status === "rejected" || scaffolds.status === "rejected"
          ? modelText("setupUnavailable")
          : "",
    });
    if (!allowProjectCode && consent?.status === "granted" && visible && consentSupported)
      void refresh(true);
  };
  const grantProjectCodeConsent = async () => {
    if (!client || !consentSupported || state.consentBusy) return;
    const configHash = state.projectCodeConsent?.configHash;
    if (!configHash) return;
    const currentClient = client;
    publish({ consentBusy: true, consentMessage: "" });
    try {
      const result = await currentClient.grantStoreProjectCodeConsent({ cwd, configHash });
      publish({ consentBusy: false, consentMessage: result.message });
      if (result.status === "saved") await refresh(true);
      else await refresh();
    } catch {
      publish({ consentBusy: false, consentMessage: modelText("setupUnavailable") });
    }
  };
  return {
    activate() {
      disposed = false;
      subscribeRecovery();
    },
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect(
      next: ReleaseToolsClient | null,
      supportsStaticInspection = true,
      supportsProjectCodeConsent = false,
    ) {
      subscribeRecovery();
      if (
        client === next &&
        staticInspectionSupported === supportsStaticInspection &&
        consentSupported === supportsProjectCodeConsent
      )
        return;
      client = next;
      staticInspectionSupported = supportsStaticInspection;
      consentSupported = supportsProjectCodeConsent;
      revision++;
      publish({
        connected: Boolean(next),
        catalog: null,
        scaffolds: [],
        projectCodeConsent: null,
        consentMessage: "",
      });
      if (next) void refresh();
    },
    refresh: () => refresh(),
    grantProjectCodeConsent,
    setVisible(next: boolean) {
      if (visible === next) return;
      visible = next;
      if (next) void refresh();
    },
    setGroup(activeGroup: string) {
      publish({ activeGroup });
    },
    toggleOptions(id: FastlaneActionId) {
      publish({ expandedId: state.expandedId === id ? null : id });
    },
    setDraft(id: FastlaneActionId, patch: Partial<ToolDraft>) {
      publish({
        drafts: { ...state.drafts, [id]: { ...(state.drafts[id] ?? EMPTY_TOOL_DRAFT), ...patch } },
      });
    },
    setOption(id: FastlaneActionId, name: keyof FastlaneActionParameters, value: unknown) {
      const draft = state.drafts[id] ?? EMPTY_TOOL_DRAFT;
      const options = { ...draft.options };
      if (value === undefined) delete options[name];
      else options[name] = value;
      publish({ drafts: { ...state.drafts, [id]: { ...draft, options } } });
    },
    setSigningRepo(signingRepo: string) {
      publish({ signingRepo });
    },
    setSigningPassword(signingPassword: string) {
      publish({ signingPassword });
    },
    recheck(id?: FastlaneActionId) {
      if (id && recovery?.isRunning(id)) return;
      if (id && state.results[id]?.status === "unknown") {
        recovery?.mark(id, false);
        const results = { ...state.results };
        delete results[id];
        publish({ results });
      }
      void refresh();
    },
    async run(id: FastlaneActionId, parameters: FastlaneActionParameters) {
      if (
        !client ||
        disposed ||
        mutation ||
        state.results[id]?.status === "unknown" ||
        recovery?.pending().includes(id)
      )
        return;
      mutation = true;
      recovery?.mark(id, true, true);
      const currentClient = client;
      const currentRevision = revision;
      const results = { ...state.results };
      delete results[id];
      publish({ runningId: id, results });
      let result: ToolResult;
      let confirmedOutcome = false;
      try {
        const response = await currentClient.runStoreAction({
          cwd,
          target: "mobile",
          actionId: id,
          ...(Object.keys(parameters).length ? { parameters } : {}),
        });
        confirmedOutcome = response.status === "completed" || response.status === "failed";
        result =
          revision === currentRevision
            ? {
                status: response.status === "completed" ? "completed" : "failed",
                message:
                  response.status === "completed"
                    ? modelText("toolFinished")
                    : toolFailureMessage(id, response.code, response.nextStep),
                value: response.status === "completed" ? (response.value ?? "") : "",
                code: response.code,
              }
            : {
                status: "unknown",
                message: modelText("connectionChanged"),
                value: "",
              };
      } catch {
        result = {
          status: "unknown",
          message: modelText("responseLost"),
          value: "",
        };
      }
      mutation = false;
      recovery?.mark(id, !confirmedOutcome);
      publish({ runningId: null, results: { ...state.results, [id]: result } });
      if (result.status !== "unknown") void refresh();
    },
    async writeScaffold(item: ToolScaffold) {
      if (!client || disposed || mutation || item.exists || item.unmet || !item.content) return;
      mutation = true;
      const currentRevision = revision;
      let written = false;
      publish({ writing: true });
      try {
        const response = await client.writeScreenshotScaffold({ cwd, scaffoldId: item.id });
        written = revision === currentRevision && response.status === "written";
        let message = modelText("scaffoldFailed");
        if (response.status === "written") message = modelText("scaffoldWritten");
        if (response.status === "refused") message = modelText("scaffoldRefused");
        const updated = [...state.scaffolds];
        const index = updated.findIndex((scaffold) => scaffold.id === item.id);
        if (index >= 0 && response.status === "written")
          updated[index] = { ...updated[index], exists: true };
        if (revision === currentRevision)
          publish({
            scaffolds: updated,
            scaffoldResults: {
              ...state.scaffoldResults,
              [item.id]: message,
            },
          });
      } catch {
        if (revision === currentRevision)
          publish({
            scaffoldResults: {
              ...state.scaffoldResults,
              [item.id]: modelText("scaffoldLost"),
            },
          });
      }
      mutation = false;
      publish({ writing: false });
      void refresh();
      return written;
    },
    async saveSigning(kind: "signing-repo" | "match-password") {
      if (!client || disposed || mutation) return;
      mutation = true;
      const currentRevision = revision;
      const credential = kind === "signing-repo" ? state.signingRepo : state.signingPassword;
      publish({ saving: true, signingMessage: "" });
      try {
        const response = await client.saveStoreSigningCredential({ cwd, kind, credential });
        let cleared: Partial<ReleaseToolsState> = {};
        if (response.status === "saved") {
          if (kind === "signing-repo" && state.signingRepo === credential)
            cleared = { signingRepo: "", signingRepoRevision: state.signingRepoRevision + 1 };
          if (kind === "match-password" && state.signingPassword === credential)
            cleared = {
              signingPassword: "",
              signingPasswordRevision: state.signingPasswordRevision + 1,
            };
        }
        if (revision === currentRevision)
          publish({
            signingMessage:
              response.status === "saved" ? modelText("signingSaved") : modelText("signingFailed"),
            ...cleared,
          });
      } catch {
        if (revision === currentRevision)
          publish({
            signingMessage: modelText("signingUnconfirmed"),
          });
      }
      mutation = false;
      publish({ saving: false });
      void refresh();
    },
    dispose() {
      disposed = true;
      revision++;
      client = null;
      unsubscribeRecovery?.();
      unsubscribeRecovery = undefined;
      listeners.clear();
      state = { ...state, signingPassword: "", signingRepo: "" };
    },
  };
}

export type ReleaseToolsModel = ReturnType<typeof createReleaseToolsModel>;
