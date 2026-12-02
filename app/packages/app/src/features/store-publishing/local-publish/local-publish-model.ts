import {
  LocalPublishConfigurationSchema,
  LocalPublishCodeSchema,
  localPublishMessage,
  type LocalPublishCode,
  type LocalPublishConfiguration,
  type LocalPublishSnapshot,
  type LocalPublishOperation,
  type LocalPublishResult,
  type LocalPublishAppSnapshot,
} from "@getpaseo/protocol/local-publish";
import type { TFunction } from "i18next";
import { storePublishToolsLocalResources } from "@/i18n/resources/store-publish-tools-local";

const EN = storePublishToolsLocalResources.en.local;

/** Stable id for a model message; the panel resolves it with `t()`, `message` keeps the English text. */
type PlainMessageKey = Exclude<keyof typeof EN.messages, "settingsSaved" | "withCode">;
export interface MessageRef {
  key: PlainMessageKey | "code";
  code?: LocalPublishCode;
  saved?: boolean;
}
export function describeMessage(ref: MessageRef, t: TFunction): string {
  const base = ref.code
    ? t("storePublishTools.local.messages.withCode", {
        message: t(`storePublishTools.local.codes.${ref.code}`, {
          defaultValue: localPublishMessage(ref.code),
        }),
        code: ref.code,
      })
    : t(`storePublishTools.local.messages.${ref.key as PlainMessageKey}`);
  return ref.saved ? t("storePublishTools.local.messages.settingsSaved", { message: base }) : base;
}
function englishOf(ref: MessageRef): string {
  const base = ref.code
    ? `${localPublishMessage(ref.code)} (${ref.code})`
    : EN.messages[ref.key as PlainMessageKey];
  return ref.saved ? `Settings saved. ${base}` : base;
}
const say = (ref: MessageRef) => ({ message: englishOf(ref), messageRef: ref });
const noMessage = { message: "", messageRef: null };

export interface LocalDraft {
  appId: string;
  name: string;
  mode: "static" | "server" | "files";
  outputDirectory: string;
  command: string;
  args: string;
  start: string;
  startArgs: string;
  healthPath: string;
  spaFallback: boolean;
  repeat: boolean;
  minutes: string;
}
export function draftFrom(config?: LocalPublishConfiguration): LocalDraft {
  const draft: LocalDraft = {
    appId: "",
    name: "",
    mode: "static",
    outputDirectory: "dist",
    command: "",
    args: "[]",
    start: "",
    startArgs: JSON.stringify(["{{port}}", "{{host}}"]),
    healthPath: "/",
    spaFallback: false,
    repeat: false,
    minutes: "60",
  };
  if (!config) return draft;
  Object.assign(draft, {
    appId: config.appId,
    name: config.name,
    mode: config.mode,
    outputDirectory: config.outputDirectory,
  });
  if (config.buildCommand) {
    draft.command = config.buildCommand.command;
    draft.args = JSON.stringify(config.buildCommand.args);
  }
  if (config.mode === "server") {
    draft.start = config.startCommand.command;
    draft.startArgs = JSON.stringify(config.startCommand.args);
    draft.healthPath = config.healthPath ?? "/";
  }
  if (config.mode === "static") draft.spaFallback = config.spaFallback ?? false;
  if (config.cadence.kind === "interval") {
    draft.repeat = true;
    draft.minutes = String(config.cadence.minutes);
  }
  return draft;
}
export function configurationFrom(draft: LocalDraft): {
  config?: LocalPublishConfiguration;
  error?: string;
  errorKey?: "invalidFields" | "invalidArgs";
} {
  try {
    const common = {
      appId: draft.appId,
      name: draft.name,
      outputDirectory: draft.outputDirectory,
      ...(draft.command
        ? { buildCommand: { command: draft.command, args: JSON.parse(draft.args) } }
        : {}),
      cadence: draft.repeat
        ? { kind: "interval", minutes: /^\d+$/.test(draft.minutes) ? Number(draft.minutes) : NaN }
        : { kind: "manual" },
    };
    const value = {
      ...common,
      mode: draft.mode,
      ...(draft.mode === "static" ? { spaFallback: draft.spaFallback } : {}),
      ...(draft.mode === "server"
        ? {
            startCommand: { command: draft.start, args: JSON.parse(draft.startArgs) },
            healthPath: draft.healthPath,
          }
        : {}),
    };
    const result = LocalPublishConfigurationSchema.safeParse(value);
    return result.success
      ? { config: result.data }
      : { error: EN.messages.invalidFields, errorKey: "invalidFields" };
  } catch {
    return { error: EN.messages.invalidArgs, errorKey: "invalidArgs" };
  }
}
export interface LocalClient {
  localPublish(input: LocalPublishOperation): Promise<LocalPublishResult>;
}
interface State {
  snapshot: LocalPublishSnapshot | null;
  selected: string | null;
  draft: LocalDraft | null;
  editing: boolean;
  draftVersion: number;
  busy: boolean;
  connected: boolean;
  message: string;
  messageRef: MessageRef | null;
  unknown: boolean;
  conflict: boolean;
}
export function createLocalPublishModel(workspaceId: string) {
  let state: State = {
    snapshot: null,
    selected: null,
    draft: null,
    editing: false,
    draftVersion: 0,
    busy: false,
    connected: false,
    ...noMessage,
    unknown: false,
    conflict: false,
  };
  let client: LocalClient | null = null;
  let generation = 0;
  let refreshing = false;
  let baselineRevision: number | null = null;
  let baselineConfig = "";
  const drafts = new Map<string, LocalDraft>();
  const listeners = new Set<() => void>();
  const update = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const accept = (snapshot: LocalPublishSnapshot) => {
    if (state.snapshot && snapshot.revision < state.snapshot.revision) return;
    if (snapshot.workspaceId !== workspaceId) throw new Error("LOCAL_PUBLISH_SCOPE_DENIED");
    let selected = state.selected;
    if (!selected && !state.editing && snapshot.apps.length === 1)
      selected = snapshot.apps[0].config.appId;
    update({ snapshot, selected });
  };
  const selectedApp = () => state.snapshot?.apps.find((app) => app.config.appId === state.selected);
  const inspect = async (force = false) => {
    if (!client || refreshing || (state.busy && !force)) return;
    refreshing = true;
    const epoch = generation;
    const current = client;
    try {
      const result = await current.localPublish({ operation: "inspect", workspaceId });
      if (epoch === generation) accept(result.snapshot);
    } catch {
      if (epoch === generation)
        update(say({ key: "checkFailed" }));
    } finally {
      if (epoch === generation) refreshing = false;
    }
  };
  const perform = async (input: LocalPublishOperation) => {
    if (!client || state.busy || state.unknown) return;
    const epoch = ++generation;
    refreshing = false;
    const current = client;
    update({ busy: true, ...noMessage, conflict: false });
    try {
      const result = await current.localPublish(input);
      if (epoch !== generation) return;
      accept(result.snapshot);
      return result;
    } catch (error) {
      if (epoch !== generation) return;
      let errorCode: unknown = "";
      if (error && typeof error === "object" && "code" in error) errorCode = error.code;
      else if (error instanceof Error) errorCode = error.message;
      const code = LocalPublishCodeSchema.safeParse(errorCode);
      update({
        ...(code.success
          ? say({ key: "code", code: code.data })
          : say({ key: "unknownResult" })),
        unknown: !code.success,
        conflict: code.success && code.data === "LOCAL_PUBLISH_STALE_CONFIG",
      });
      await inspect(true);
    } finally {
      if (epoch === generation) update({ busy: false });
    }
  };
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect(next: LocalClient | null) {
      generation++;
      refreshing = false;
      client = next;
      update({
        connected: !!next,
        busy: false,
        unknown: state.unknown || state.busy,
        ...(state.busy
          ? say({ key: "connectionChanged" })
          : {}),
      });
    },
    inspect,
    select(appId: string | null) {
      if (state.busy) return;
      if (state.draft) drafts.set(state.selected ?? "", state.draft);
      update({ selected: appId, draft: null, editing: false, conflict: false });
    },
    edit() {
      if (state.busy) return;
      const app = selectedApp();
      baselineRevision = app?.revision ?? null;
      baselineConfig = JSON.stringify(app?.config);
      update({
        draft: drafts.get(app?.config.appId ?? "") ?? draftFrom(app?.config),
        editing: true,
        draftVersion: state.draftVersion + 1,
        conflict: false,
      });
    },
    add() {
      if (state.busy) return;
      baselineRevision = null;
      update({
        selected: null,
        draft: drafts.get("") ?? draftFrom(),
        editing: true,
        draftVersion: state.draftVersion + 1,
        conflict: false,
      });
    },
    change(patch: Partial<LocalDraft>) {
      if (state.busy || !state.draft) return;
      const draft = { ...state.draft, ...patch };
      drafts.set(state.selected ?? "", draft);
      update({ draft });
    },
    async save(build: boolean) {
      if (!state.draft || !state.snapshot) return;
      const draftKey = state.selected ?? "";
      const parsed = configurationFrom(state.draft);
      if (!parsed.config) {
        update(say({ key: parsed.errorKey! }));
        return;
      }
      const app = selectedApp();
      if (
        app &&
        baselineRevision !== app.revision &&
        baselineConfig !== JSON.stringify(app.config) &&
        !state.conflict
      ) {
        update({
          conflict: true,
          ...say({ key: "staleSaved" }),
        });
        return;
      }
      const result = await perform({
        operation: "configure",
        workspaceId,
        expectedRevision: state.snapshot.revision,
        config: parsed.config,
      });
      if (!result) return;
      const saved = result.snapshot.apps.find((item) => item.config.appId === parsed.config!.appId);
      if (!saved || JSON.stringify(saved.config) !== JSON.stringify(parsed.config)) {
        update({
          unknown: true,
          ...say({ key: "saveUnclear" }),
        });
        await inspect();
        return;
      }
      drafts.delete(draftKey);
      update({ selected: parsed.config.appId, draft: null, editing: false });
      if (build) {
        const built = await perform({
          operation: "build",
          workspaceId,
          appId: parsed.config.appId,
        });
        if (!built && state.messageRef) update(say({ ...state.messageRef, saved: true }));
      }
    },
    useSaved() {
      const app = selectedApp();
      baselineRevision = app?.revision ?? null;
      baselineConfig = JSON.stringify(app?.config);
      update({
        draft: draftFrom(app?.config),
        draftVersion: state.draftVersion + 1,
        conflict: false,
        ...noMessage,
      });
    },
    reviewUnknown() {
      update({
        unknown: false,
        ...say({ key: "reviewUnknown" }),
      });
    },
    run(operation: "build" | "start" | "stop") {
      if (!state.selected) return Promise.resolve();
      return perform({ operation, workspaceId, appId: state.selected });
    },
    resume(app: LocalPublishAppSnapshot) {
      return perform({
        operation: "configure",
        workspaceId,
        expectedRevision: state.snapshot!.revision,
        config: app.config,
      });
    },
    rollback(releaseId: string) {
      return state.selected
        ? perform({ operation: "rollback", workspaceId, appId: state.selected, releaseId })
        : Promise.resolve();
    },
    remove() {
      return state.selected
        ? perform({
            operation: "remove",
            workspaceId,
            appId: state.selected,
            expectedRevision: state.snapshot!.revision,
          })
        : Promise.resolve();
    },
  };
}
export type LocalPublishModel = ReturnType<typeof createLocalPublishModel>;
