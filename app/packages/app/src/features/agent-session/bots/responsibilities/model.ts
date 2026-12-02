import { z } from "zod";
import {
  SongResponsibilitiesRequestSchema,
  SongResponsibilitiesResultSchema,
  type SongResponsibilitiesRequest,
  type SongResponsibilitiesResult,
  type SongResponsibility,
  type SongResponsibilityControl,
  type SongResponsibilityControlReceipt,
} from "@getpaseo/protocol/song-responsibilities";
import {
  SongConnectionsResultSchema,
  type SongConnectionCatalog,
  type SongConnectionSnapshot,
  type SongConnectionsRequest,
  type SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import {
  ResponsibilityFormSchema,
  ResponsibilitySelectionSchema,
  emptyResponsibilityForm,
  responsibilityFormFor,
  responsibilityDraftKey,
  responsibilityIntentDigest,
  validateResponsibilityForm,
  responsibilitySourceRule,
  type ResponsibilityForm,
  type ResponsibilitySelection,
  type ResponsibilityTextField,
} from "./draft";
import type { ResponsibilityDraftStore } from "./storage";

type Mutation = Exclude<
  SongResponsibilitiesRequest,
  { action: "snapshot" | "control_snapshot" | "recover" }
>;
const PendingSchema = z.strictObject({
  request: SongResponsibilitiesRequestSchema,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
const JournalSchema = z.strictObject({
  version: z.literal(1),
  selection: ResponsibilitySelectionSchema,
  form: ResponsibilityFormSchema,
  editor: z
    .union([
      z.literal("new"),
      z.strictObject({ id: z.string(), revision: z.number().int().positive() }),
    ])
    .nullable(),
  pending: PendingSchema.nullable(),
  drafts: z
    .record(
      z.string(),
      z.strictObject({
        form: ResponsibilityFormSchema,
        revision: z.number().int().positive().nullable(),
      }),
    )
    .default({}),
});
type Journal = z.infer<typeof JournalSchema>;

export interface ResponsibilityPorts {
  execute(request: SongResponsibilitiesRequest): Promise<SongResponsibilitiesResult>;
  connections(request: SongConnectionsRequest): Promise<SongConnectionsResult>;
  drafts: ResponsibilityDraftStore;
  /** Includes current canonical selection, online/capability gates and owner authorization. */
  isCurrent(): boolean;
  /** Changes even when the same target is regranted or the same route reopens. */
  authorityKey(): string;
  sourceRulesSupported?(): boolean;
  confirm(input: { title: string; message: string; confirmLabel: string }): Promise<boolean>;
  now?(): number;
  exactStop?(selection: ResponsibilitySelection, record: SongResponsibility): Promise<void>;
  openConversation?(selection: ResponsibilitySelection): Promise<void>;
  openConnections?(selection: ResponsibilitySelection): void | Promise<void>;
  openSchedules?(selection: ResponsibilitySelection): void | Promise<void>;
}

/** Only use when the authenticated host explicitly proves that no mutation was admitted. */
export class ResponsibilityNotAdmittedError extends Error {}

export interface ResponsibilityState {
  ready: boolean;
  busy: boolean;
  inspecting: boolean;
  savingDraft: boolean;
  draftError: string | null;
  error: string | null;
  notice: string | null;
  form: ResponsibilityForm;
  editor: Journal["editor"];
  records: SongResponsibility[];
  controls: SongResponsibilityControl[];
  controlsReady: boolean;
  privateErrors: Record<string, string>;
  nextRequestId: string | null;
  pending: Journal["pending"];
  recovery: "not_found" | "prepared" | "committed" | "retired" | null;
  review: Mutation | null;
  connections: SongConnectionSnapshot | null;
  catalog: SongConnectionCatalog | null;
  toolSchema: {
    name: string;
    inputSchema: string;
    catalogRevision: number;
    configRevision: string;
  } | null;
  drafts: Journal["drafts"];
}

const safeCode = (error: unknown, fallback = "SONG_RESPONSIBILITY_UNAVAILABLE") => {
  const code = error instanceof Error ? error.message : "";
  return /^SONG_[A-Z_]{1,100}$/.test(code) ? code : fallback;
};

// Host source sealing canonicalizes JSON keys; argument order is not a scope change.
const canonicalJson = (input: unknown) =>
  JSON.stringify(input, (_key, value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const object = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(object)
        .sort()
        .map((key) => [key, object[key]]),
    );
  });

export function createResponsibilityModel(
  selection: ResponsibilitySelection,
  ports: ResponsibilityPorts,
) {
  const key = responsibilityDraftKey(ResponsibilitySelectionSchema.parse(selection));
  const target = {
    dotId: selection.dotId,
    serverId: selection.serverId,
    workspaceId: selection.workspaceId,
    agentId: selection.agentId,
  };
  const connectionTarget = {
    dotId: selection.dotId,
    workspaceId: selection.workspaceId,
    agentId: selection.agentId,
  };
  let state: ResponsibilityState = {
    ready: false,
    busy: false,
    inspecting: false,
    savingDraft: false,
    draftError: null,
    error: null,
    notice: null,
    form: emptyResponsibilityForm(),
    editor: "new",
    records: [],
    controls: [],
    controlsReady: false,
    privateErrors: {},
    nextRequestId: null,
    pending: null,
    recovery: null,
    review: null,
    connections: null,
    catalog: null,
    toolSchema: null,
    drafts: {},
  };
  let active = false;
  let generation = 0;
  let stored: string | null = null;
  let saving = Promise.resolve();
  let hydration: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<ResponsibilityState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const currentEditor = (): ResponsibilityState["editor"] => state.editor;
  const stamp = () => `${generation}:${ports.authorityKey()}`;
  const current = (token = stamp()) => active && ports.isCurrent() && token === stamp();
  const savedDrafts = () =>
    state.editor
      ? {
          ...state.drafts,
          [state.editor === "new" ? "new" : state.editor.id]: {
            form: state.form,
            revision: state.editor === "new" ? null : state.editor.revision,
          },
        }
      : state.drafts;
  const journal = (): Journal => ({
    version: 1,
    selection,
    form: state.form,
    editor: state.editor,
    pending: state.pending,
    drafts: savedDrafts(),
  });
  const persist = (): Promise<void> => {
    const raw = JSON.stringify(journal());
    publish({ savingDraft: true });
    const work = saving
      .catch(() => undefined)
      .then(async () => {
        if (state.draftError) throw new Error(state.draftError);
        await ports.drafts.write(key, stored, raw);
        stored = raw;
        return undefined;
      });
    saving = work;
    void work.then(
      () => {
        if (saving === work) publish({ savingDraft: false });
        return undefined;
      },
      (error) =>
        publish({
          savingDraft: false,
          draftError: safeCode(error, "SONG_RESPONSIBILITY_DRAFT_WRITE_FAILED"),
        }),
    );
    return work;
  };
  const retain = () => {
    void persist().catch(() => undefined);
  };
  function assertRecord(record: Pick<SongResponsibility, "id" | "target">, expectedId?: string) {
    if (
      record.target.dotId !== target.dotId ||
      record.target.serverId !== target.serverId ||
      record.target.workspaceId !== target.workspaceId ||
      record.target.agentId !== target.agentId
    )
      throw new Error("SONG_RESPONSIBILITY_DENIED");
    if (expectedId && record.id !== expectedId) throw new Error("SONG_RESPONSIBILITY_DENIED");
  }
  const readResult = (raw: SongResponsibilitiesResult, expectedId?: string) => {
    const result = SongResponsibilitiesResultSchema.parse(raw);
    if (result.type === "snapshot")
      result.records.forEach((record) => assertRecord(record, expectedId));
    else if (result.type === "controls") {
      result.controls.forEach((control) => assertRecord(control));
      if (new Set(result.controls.map((control) => control.id)).size !== result.controls.length)
        throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
    } else if (result.type === "control_receipt") assertRecord(result.control, expectedId);
    else if (result.record) assertRecord(result.record, expectedId);
    return result;
  };
  const controlFor = (record: SongResponsibility): SongResponsibilityControl => ({
    id: record.id,
    target: record.target,
    revision: record.revision,
    status: record.status,
    desiredState: record.desiredState,
    code: null,
  });
  const clearPresented = () =>
    publish({
      records: [],
      controls: [],
      controlsReady: false,
      nextRequestId: null,
      privateErrors: {},
      review: null,
    });
  const applyControl = (control: SongResponsibilityControl) => {
    const existing = state.controls.find((entry) => entry.id === control.id);
    const latest = existing && existing.revision > control.revision ? existing : control;
    publish({
      controls: [...state.controls.filter((entry) => entry.id !== control.id), latest],
      // A control receipt never admits private details, even if an older read did.
      records: state.records.filter((entry) => entry.id !== control.id),
    });
  };
  const applyRecord = (record: SongResponsibility) => {
    const existing = state.controls.find((entry) => entry.id === record.id);
    if (existing && existing.revision > record.revision) return;
    const privateErrors = { ...state.privateErrors };
    delete privateErrors[record.id];
    publish({
      records: [...state.records.filter((entry) => entry.id !== record.id), record],
      controls: [...state.controls.filter((entry) => entry.id !== record.id), controlFor(record)],
      privateErrors,
    });
  };
  const hidePrivate = (id: string) => {
    const code = "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE" as const;
    publish({
      records: state.records.filter((record) => record.id !== id),
      controls: state.controls.map((control) =>
        control.id === id ? { ...control, code } : control,
      ),
      privateErrors: { ...state.privateErrors, [id]: code },
      review: null,
    });
  };
  async function hydrate() {
    if (state.ready) return;
    if (hydration) return hydration;
    hydration = (async () => {
      try {
        const raw = await ports.drafts.read(key);
        if (raw !== null) {
          const saved = JournalSchema.parse(JSON.parse(raw));
          if (responsibilityDraftKey(saved.selection) !== key)
            throw new Error("SONG_RESPONSIBILITY_DRAFT_INVALID");
          if (
            saved.pending &&
            (saved.pending.request.action === "snapshot" ||
              saved.pending.request.action === "control_snapshot" ||
              saved.pending.request.action === "recover" ||
              responsibilityIntentDigest(saved.pending.request) !== saved.pending.digest)
          )
            throw new Error("SONG_RESPONSIBILITY_DRAFT_INVALID");
          if (
            saved.pending?.request.action === "create" &&
            responsibilityDraftKey({
              ...saved.pending.request.target,
              provider: selection.provider,
              model: selection.model,
            }) !== key
          )
            throw new Error("SONG_RESPONSIBILITY_DRAFT_INVALID");
          publish({
            form: saved.form,
            editor: saved.editor,
            pending: saved.pending,
            drafts: saved.drafts,
          });
        }
        stored = raw;
        publish({ ready: true, draftError: null });
      } catch (error) {
        publish({ draftError: safeCode(error, "SONG_RESPONSIBILITY_DRAFT_INVALID") });
      } finally {
        hydration = null;
      }
    })();
    return hydration;
  }
  function presentRefreshFailure(error: unknown, token: string) {
    if (current(token)) {
      const code = safeCode(error);
      if (code === "SONG_RESPONSIBILITY_DENIED") clearPresented();
      else if (
        code === "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE" &&
        state.pending &&
        "id" in state.pending.request
      )
        hidePrivate(state.pending.request.id);
      publish({ error: safeCode(error) });
    }
  }
  async function refresh() {
    if (!current() || state.busy) return;
    const token = stamp();
    clearPresented();
    publish({ busy: true, inspecting: true, error: null });
    try {
      await hydrate();
      if (!current(token) || !state.ready) return;
      const result = readResult(await ports.execute({ action: "control_snapshot", target }));
      if (!current(token)) return;
      if (result.type !== "controls") throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
      publish({
        controls: result.controls,
        controlsReady: true,
        nextRequestId: result.nextRequestId,
      });
      for (const control of result.controls) {
        if (!current(token)) return;
        if (control.code) continue;
        try {
          const details = readResult(
            await ports.execute({ action: "snapshot", target, recordId: control.id }),
            control.id,
          );
          if (!current(token)) return;
          if (
            details.type !== "snapshot" ||
            details.records.length !== 1 ||
            details.records[0]!.revision < control.revision
          )
            throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
          applyRecord(details.records[0]!);
          publish({ nextRequestId: details.nextRequestId });
        } catch (error) {
          if (!current(token)) return;
          const code = safeCode(error);
          if (code === "SONG_RESPONSIBILITY_DENIED") throw error;
          publish({ privateErrors: { ...state.privateErrors, [control.id]: code } });
        }
      }
      if (state.pending) await recoverPending(token);
    } catch (error) {
      presentRefreshFailure(error, token);
    } finally {
      if (current(token)) publish({ busy: false, inspecting: false });
    }
  }
  function acceptControlReceipt(
    result: SongResponsibilityControlReceipt,
    pending: NonNullable<Journal["pending"]>,
  ) {
    const request = pending.request;
    if (
      (request.action !== "pause" && request.action !== "complete") ||
      result.requestId !== request.requestId ||
      result.digest !== pending.digest ||
      result.control.id !== request.id ||
      result.control.revision < request.expectedRevision
    )
      throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
    applyControl(result.control);
    publish({ recovery: result.status, nextRequestId: result.nextRequestId });
  }
  async function confirmPending(pending: NonNullable<Journal["pending"]>, notice: string) {
    const drafts = { ...savedDrafts() };
    const request = pending.request;
    const savedForm = request.action === "create" || request.action === "edit";
    if (request.action === "create") delete drafts.new;
    else if (request.action === "edit") delete drafts[request.id];
    publish({
      pending: null,
      editor: savedForm ? null : state.editor,
      drafts,
      review: null,
      notice,
    });
    try {
      await persist();
    } catch (error) {
      publish({ pending });
      throw error;
    }
  }
  async function recoverPending(token: string) {
    const pending = state.pending;
    if (!pending || !current(token) || !("requestId" in pending.request)) return;
    const result = readResult(
      await ports.execute({
        action: "recover",
        target,
        requestId: pending.request.requestId,
        expectedDigest: pending.digest,
      }),
      "id" in pending.request ? pending.request.id : undefined,
    );
    if (!current(token)) return;
    if (result.type === "control_receipt") {
      acceptControlReceipt(result, pending);
      if (result.status === "committed")
        await confirmPending(
          pending,
          "Original control decision confirmed; private details remain unavailable",
        );
      else
        publish({
          notice: "Control decision is prepared; inspect the original request to confirm",
        });
      return;
    }
    if (result.type !== "recovery") throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
    publish({ recovery: result.status, nextRequestId: result.nextRequestId });
    if (result.status === "committed") {
      if (!result.record) throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
      applyRecord(result.record);
      await confirmPending(pending, "Original request confirmed");
    }
  }
  async function dispatch(request: Mutation, token: string) {
    const pending = { request, digest: responsibilityIntentDigest(request) };
    publish({ pending, recovery: null, review: null });
    // An acknowledgement failure here must never start a host write.
    await persist();
    if (!current(token)) return;
    try {
      const result = readResult(
        await ports.execute(request),
        "id" in request ? request.id : undefined,
      );
      if (!current(token)) return;
      if (result.type === "control_receipt") {
        acceptControlReceipt(result, pending);
        if (result.status === "committed")
          await confirmPending(
            pending,
            "Control decision confirmed; private details remain unavailable",
          );
        else
          publish({
            notice: "Control decision is prepared; inspect the original request to confirm",
          });
        return;
      }
      if (result.type !== "responsibility") throw new Error("SONG_RESPONSIBILITY_INVALID_RESPONSE");
      applyRecord(result.record);
      publish({ nextRequestId: result.nextRequestId });
      await confirmPending(pending, "Responsibility saved");
    } catch (error) {
      if (!current(token)) return;
      if (safeCode(error) === "SONG_RESPONSIBILITY_DENIED") clearPresented();
      else if (safeCode(error) === "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE" && "id" in request)
        hidePrivate(request.id);
      if (error instanceof ResponsibilityNotAdmittedError) {
        publish({ pending: null, error: safeCode(error, "SONG_RESPONSIBILITY_NOT_ADMITTED") });
        try {
          await persist();
        } catch (failure) {
          publish({ pending });
          throw failure;
        }
      } else
        publish({
          pending,
          recovery: null,
          error: safeCode(error, "SONG_RESPONSIBILITY_OUTCOME_UNKNOWN"),
        });
    }
  }
  async function submitReview() {
    if (!canEditForm() || !state.review || state.draftError) return;
    const reviewed = state.review;
    const policySupported = () =>
      !((reviewed.action === "create" || reviewed.action === "edit") && reviewed.sourceRule) ||
      ports.sourceRulesSupported?.() === true;
    const retainUnsupportedDraft = () =>
      publish({
        review: null,
        error:
          "Update this device and computer for scheduled source-change support. Your draft is retained.",
      });
    if (!policySupported()) {
      retainUnsupportedDraft();
      return;
    }
    const token = stamp();
    publish({ busy: true, error: null, notice: null });
    try {
      const approved = await ports.confirm({
        title: "Save responsibility?",
        message: `${selection.provider} / ${selection.model ?? "Provider default"}. Requires the selected computer online. Source operations, budget and update criteria are limited to this review.`,
        confirmLabel: "Save responsibility",
      });
      if (!approved || !current(token) || state.review !== reviewed) return;
      if (!policySupported()) {
        retainUnsupportedDraft();
        return;
      }
      await dispatch(reviewed, token);
    } catch (error) {
      if (current(token))
        publish({ error: safeCode(error, "SONG_RESPONSIBILITY_DRAFT_WRITE_FAILED") });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  const canEdit = () =>
    current() && state.ready && state.controlsReady && !state.busy && !state.pending;
  const canEditForm = () => {
    const editor = state.editor;
    return (
      canEdit() &&
      (editor === "new" || (!!editor && state.records.some((record) => record.id === editor.id)))
    );
  };
  function review() {
    if (!canEditForm() || !state.nextRequestId || state.draftError || !state.editor) return;
    const editor = state.editor;
    if (
      editor !== "new" &&
      state.records.find((record) => record.id === editor.id)?.revision !== editor.revision
    ) {
      publish({
        error:
          "The saved responsibility changed. Your draft is retained; reload the saved version before reviewing. (SONG_RESPONSIBILITY_REVISION_CHANGED)",
      });
      return;
    }
    const error = validateResponsibilityForm(state.form, (ports.now ?? Date.now)());
    if (error) {
      publish({ error });
      return;
    }
    const form = state.form;
    if (form.sourceRuleMode === "source-change" && ports.sourceRulesSupported?.() !== true) {
      publish({
        error:
          "Update this device and computer for scheduled source-change support. Your draft is retained.",
      });
      return;
    }
    const fields = {
      name: form.name,
      objective: form.objective,
      updateCriteria: form.updateCriteria,
      expectedProvider: selection.provider,
      expectedModel: selection.model,
      runOn: { type: form.runOn },
      nextWakeAt: form.nextWakeAt,
      sourceCeiling: form.sources,
      ...(responsibilitySourceRule(form) ? { sourceRule: responsibilitySourceRule(form) } : {}),
      budget: { maxWakes: Number(form.maxWakes), expiresAt: form.expiresAt },
    };
    const intent =
      state.editor === "new"
        ? { action: "create" as const, target, requestId: state.nextRequestId, ...fields }
        : {
            action: "edit" as const,
            id: state.editor.id,
            expectedRevision: state.editor.revision,
            requestId: state.nextRequestId,
            ...fields,
          };
    const parsed = SongResponsibilitiesRequestSchema.safeParse(intent);
    if (
      !parsed.success ||
      parsed.data.action === "snapshot" ||
      parsed.data.action === "control_snapshot" ||
      parsed.data.action === "recover"
    ) {
      publish({ error: "SONG_RESPONSIBILITY_INVALID" });
      return;
    }
    publish({ review: parsed.data, error: null });
  }
  function stateChangeReview(
    action: "pause" | "resume" | "complete",
    record: SongResponsibility | undefined,
    control: SongResponsibilityControl,
  ) {
    let label = "Complete";
    if (action === "pause") label = "Pause";
    else if (action === "resume") label = "Resume";
    const name = record?.name ?? `Responsibility ${control.id}`;
    let explanation: string;
    if (action === "pause")
      explanation =
        "Pause stops future checks. Inspect the current run to confirm cleanup; completed effects remain.";
    else if (action === "complete")
      explanation =
        "This records your completion decision and stops future checks. Inspect the current run to confirm cleanup.";
    else
      explanation = `Resume uses the same conversation, sources and budget. Next check: ${state.form.nextWakeAt}.`;
    return {
      title: `${label} responsibility?`,
      message: `${name}. ${explanation}`,
      confirmLabel: `${label} responsibility`,
    };
  }
  async function changeState(id: string, action: "pause" | "resume" | "complete") {
    if (!canEdit() || !state.nextRequestId || state.draftError) return;
    const record = state.records.find((entry) => entry.id === id);
    const control = state.controls.find((entry) => entry.id === id);
    if (!control || (!record && action === "resume")) return;
    const token = stamp();
    const request = SongResponsibilitiesRequestSchema.safeParse({
      action,
      id,
      expectedRevision: control.revision,
      requestId: state.nextRequestId,
      ...(action === "resume" ? { nextWakeAt: state.form.nextWakeAt } : {}),
    });
    if (
      !request.success ||
      request.data.action === "snapshot" ||
      request.data.action === "control_snapshot" ||
      request.data.action === "recover"
    ) {
      publish({ error: "Enter a future next check before resuming" });
      return;
    }
    if (action === "resume" && Date.parse(state.form.nextWakeAt) <= (ports.now ?? Date.now)()) {
      publish({ error: "Enter a future next check before resuming" });
      return;
    }
    publish({ busy: true, error: null });
    try {
      const approved = await ports.confirm(stateChangeReview(action, record, control));
      if (!approved || !current(token)) return;
      await dispatch(request.data, token);
    } catch (error) {
      if (current(token)) publish({ error: safeCode(error) });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  async function loadSources() {
    if (!canEditForm()) return;
    const token = stamp();
    publish({ busy: true, error: null });
    try {
      const result = SongConnectionsResultSchema.parse(
        await ports.connections({ action: "snapshot", target: connectionTarget }),
      );
      if (!current(token)) return;
      if (
        result.type !== "snapshot" ||
        result.snapshot.target.dotId !== connectionTarget.dotId ||
        result.snapshot.target.workspaceId !== connectionTarget.workspaceId ||
        result.snapshot.target.agentId !== connectionTarget.agentId
      )
        throw new Error("SONG_RESPONSIBILITY_DENIED");
      publish({ connections: result.snapshot });
    } catch (error) {
      if (current(token)) publish({ error: safeCode(error) });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  async function inspectSource() {
    if (!canEditForm() || !state.form.sourceServer) return;
    const serverName = state.form.sourceServer;
    const token = stamp();
    publish({ busy: true, error: null, catalog: null, toolSchema: null });
    try {
      const result = SongConnectionsResultSchema.parse(
        await ports.connections({ action: "read_catalog", target: connectionTarget, serverName }),
      );
      if (!current(token)) return;
      if (result.type !== "catalog" || result.catalog.serverName !== serverName)
        throw new Error("SONG_RESPONSIBILITY_DENIED");
      publish({ catalog: result.catalog });
    } catch (error) {
      if (current(token)) publish({ error: safeCode(error) });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  async function describeSource() {
    if (!canEditForm() || !state.catalog || !state.form.sourceOperation.startsWith("tool:")) return;
    const catalog = state.catalog;
    const name = state.form.sourceOperation.slice(5);
    const token = stamp();
    publish({ busy: true, error: null, toolSchema: null });
    try {
      const result = SongConnectionsResultSchema.parse(
        await ports.connections({
          action: "describe_tool",
          target: connectionTarget,
          serverName: catalog.serverName,
          toolName: name,
        }),
      );
      if (!current(token)) return;
      if (
        result.type !== "tool" ||
        result.tool.name !== name ||
        result.catalogRevision !== catalog.revision ||
        result.configRevision !== catalog.configRevision
      )
        throw new Error("SONG_RESPONSIBILITY_DENIED");
      publish({
        toolSchema: {
          name,
          inputSchema: result.inputSchema,
          catalogRevision: result.catalogRevision,
          configRevision: result.configRevision,
        },
      });
    } catch (error) {
      if (current(token)) publish({ error: safeCode(error) });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  function captureSourceReady(
    server: SongConnectionSnapshot["servers"][number] | undefined,
    catalog: SongConnectionCatalog,
  ): server is SongConnectionSnapshot["servers"][number] & {
    capabilities: NonNullable<SongConnectionSnapshot["servers"][number]["capabilities"]>;
  } {
    return !(
      !server?.capabilities ||
      server.capabilities.status !== "supported" ||
      !server.enabled ||
      server.stale ||
      catalog.partial ||
      !catalog.enabled ||
      !state.connections?.global.enabled ||
      !state.connections.specialist.enabled ||
      !state.connections.nativeMcpSuppressed ||
      catalog.serverName !== state.form.sourceServer
    );
  }
  function readCaptureOperation(
    server: SongConnectionSnapshot["servers"][number] & {
      capabilities: NonNullable<SongConnectionSnapshot["servers"][number]["capabilities"]>;
    },
    catalog: SongConnectionCatalog,
  ) {
    let operation: Extract<
      SongConnectionsRequest,
      { action: "capture_monitor_source" }
    >["operation"];
    try {
      if (state.form.sourceOperation.startsWith("tool:")) {
        const name = state.form.sourceOperation.slice(5);
        if (
          !server.capabilities.tools ||
          !catalog.tools.some((tool) => tool.name === name && tool.enabled)
        )
          throw new Error();
        if (
          state.toolSchema?.name !== name ||
          state.toolSchema.catalogRevision !== catalog.revision ||
          state.toolSchema.configRevision !== catalog.configRevision
        ) {
          publish({ error: "Review the exact input schema before adding this operation" });
          return undefined;
        }
        const args: unknown = JSON.parse(state.form.sourceArguments);
        if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error();
        operation = { kind: "tool", name, arguments: args as Record<string, unknown> };
      } else {
        const uri = state.form.sourceOperation.slice(9);
        if (
          !state.form.sourceOperation.startsWith("resource:") ||
          !server.capabilities.resources ||
          !catalog.resources?.some((resource) => resource.uri === uri && resource.enabled)
        )
          throw new Error();
        operation = { kind: "resource", uri };
      }
      return operation;
    } catch {
      publish({ error: "Choose an enabled operation and enter valid exact JSON arguments" });
      return undefined;
    }
  }
  function assertCapturedSource(
    result: SongConnectionsResult,
    catalog: SongConnectionCatalog,
    operation: Extract<SongConnectionsRequest, { action: "capture_monitor_source" }>["operation"],
    expiresAt: number,
  ): asserts result is Extract<SongConnectionsResult, { type: "monitor-source" }> {
    if (
      result.type !== "monitor-source" ||
      result.source.serverName !== catalog.serverName ||
      result.source.target.agentId !== selection.agentId ||
      result.source.target.dotId !== selection.dotId ||
      result.source.target.workspaceId !== selection.workspaceId ||
      result.source.configRevision !== catalog.configRevision ||
      result.source.catalogRevision !== catalog.revision ||
      result.source.expiresAt !== expiresAt ||
      canonicalJson(result.source.operation) !== canonicalJson(operation)
    )
      throw new Error("SONG_RESPONSIBILITY_DENIED");
  }
  async function captureSource() {
    if (!canEditForm() || !state.catalog || state.form.sources.length >= 32) return;
    const catalog = state.catalog;
    const server = state.connections?.servers.find((entry) => entry.name === catalog.serverName);
    if (!captureSourceReady(server, catalog)) {
      publish({ error: "SONG_RESPONSIBILITY_SOURCE_SETUP_REQUIRED" });
      return;
    }
    const token = stamp();
    const expiresAt = Date.parse(state.form.expiresAt);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= (ports.now ?? Date.now)()) {
      publish({ error: "Enter a future budget expiry before reviewing sources" });
      return;
    }
    const operation = readCaptureOperation(server, catalog);
    if (!operation) return;
    publish({ busy: true, error: null });
    try {
      const result = SongConnectionsResultSchema.parse(
        await ports.connections({
          action: "capture_monitor_source",
          target: connectionTarget,
          serverName: catalog.serverName,
          operation,
          expectedCatalogRevision: catalog.revision,
          expectedConfigRevision: catalog.configRevision,
          expiresAt,
        }),
      );
      if (!current(token)) return;
      assertCapturedSource(result, catalog, operation, expiresAt);
      publish({
        form: {
          ...state.form,
          sources: [
            ...state.form.sources.filter((source) => source.seal !== result.source.seal),
            result.source,
          ],
        },
        review: null,
      });
      await persist();
    } catch (error) {
      if (current(token)) publish({ error: safeCode(error) });
    } finally {
      if (current(token)) publish({ busy: false });
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setActive(value: boolean) {
      generation++;
      active = value;
      publish({
        busy: false,
        inspecting: false,
        review: null,
        records: [],
        controls: [],
        controlsReady: false,
        nextRequestId: null,
        privateErrors: {},
        connections: null,
        catalog: null,
        toolSchema: null,
      });
      if (value) void refresh();
    },
    refresh,
    review,
    submitReview,
    changeState,
    loadSources,
    inspectSource,
    describeSource,
    captureSource,
    setRunOn(value: "local" | "cloud") {
      if (!canEditForm()) return;
      publish({ form: { ...state.form, runOn: value }, review: null, error: null });
      retain();
    },
    setText(field: ResponsibilityTextField, value: string) {
      const resumeTime =
        canEdit() &&
        state.editor === null &&
        field === "nextWakeAt" &&
        state.records.some((record) => record.desiredState === "paused");
      if (!canEditForm() && !resumeTime) return;
      const parsed = ResponsibilityFormSchema.safeParse({ ...state.form, [field]: value });
      if (!parsed.success) return;
      publish({
        form: parsed.data,
        review: null,
        error: null,
        ...(["sourceServer", "sourceOperation"].includes(field) ? { toolSchema: null } : {}),
        ...(field === "sourceServer" ? { catalog: null } : {}),
      });
      retain();
    },
    removeSource(seal: string) {
      if (!canEditForm()) return;
      publish({
        form: {
          ...state.form,
          sources: state.form.sources.filter((source) => source.seal !== seal),
        },
        review: null,
      });
      retain();
    },
    newResponsibility() {
      if (canEdit()) {
        const drafts = savedDrafts();
        publish({
          drafts,
          editor: "new",
          form: drafts.new?.form ?? emptyResponsibilityForm(),
          review: null,
          error: null,
        });
        retain();
      }
    },
    edit(id: string) {
      if (!canEdit()) return;
      const record = state.records.find((entry) => entry.id === id);
      if (!record) return;
      const drafts = savedDrafts();
      publish({
        drafts,
        editor: { id, revision: drafts[id]?.revision ?? record.revision },
        form: drafts[id]?.form ?? responsibilityFormFor(record),
        review: null,
        error: null,
      });
      retain();
    },
    cancelReview() {
      if (!state.busy) publish({ review: null });
    },
    async reloadSavedVersion() {
      if (!canEdit() || !state.editor || state.editor === "new") return;
      const id = state.editor.id;
      const token = stamp();
      await refresh();
      const editorAfterRefresh = currentEditor();
      if (
        !current(token) ||
        !canEdit() ||
        state.error ||
        !editorAfterRefresh ||
        editorAfterRefresh === "new" ||
        editorAfterRefresh.id !== id
      )
        return;
      const record = state.records.find((entry) => entry.id === id);
      if (!record) return;
      publish({ busy: true });
      try {
        const approved = await ports.confirm({
          title: "Reload saved responsibility?",
          message:
            "This replaces this responsibility's unsaved edits with its current saved version. Other drafts are retained.",
          confirmLabel: "Reload saved version",
        });
        if (
          !approved ||
          !current(token) ||
          state.records.find((entry) => entry.id === id)?.revision !== record.revision
        )
          return;
        const drafts = { ...savedDrafts() };
        delete drafts[id];
        publish({
          drafts,
          editor: { id, revision: record.revision },
          form: responsibilityFormFor(record),
          review: null,
          error: null,
        });
        await persist();
      } catch (error) {
        if (current(token)) publish({ error: safeCode(error) });
      } finally {
        if (current(token)) publish({ busy: false });
      }
    },
    async retryExact() {
      const pending = state.pending;
      if (
        !current() ||
        !state.controlsReady ||
        state.busy ||
        state.draftError ||
        !pending ||
        !["not_found", "prepared"].includes(state.recovery ?? "") ||
        pending.request.action === "snapshot" ||
        pending.request.action === "control_snapshot" ||
        pending.request.action === "recover"
      )
        return;
      const token = stamp();
      publish({ busy: true, error: null });
      try {
        const approved = await ports.confirm({
          title: "Retry the exact saved request?",
          message: `Request ${pending.request.requestId}. Its original intent and identity are retained. No replacement responsibility is created.`,
          confirmLabel: "Retry exact request",
        });
        if (approved && current(token)) await dispatch(pending.request, token);
      } catch (error) {
        if (current(token)) publish({ error: safeCode(error) });
      } finally {
        if (current(token)) publish({ busy: false });
      }
    },
    async retryDraft() {
      if (!current() || state.busy) return;
      try {
        const raw = await ports.drafts.read(key);
        if (raw !== stored && raw !== JSON.stringify(journal()))
          throw new Error("SONG_RESPONSIBILITY_DRAFT_CONFLICT");
        stored = raw;
        publish({ draftError: null });
        if (!state.ready) await hydrate();
        else await persist();
      } catch (error) {
        publish({ draftError: safeCode(error, "SONG_RESPONSIBILITY_DRAFT_WRITE_FAILED") });
      }
    },
    async stop(id: string) {
      if (!canEdit() || !ports.exactStop) return;
      const record = state.records.find((entry) => entry.id === id);
      if (
        !record?.activeWake?.runId ||
        record.activeWake.phase !== "admitted" ||
        !record.scheduleId ||
        record.activeWake.scheduleId !== record.scheduleId
      )
        return;
      const token = stamp();
      publish({ busy: true, error: null });
      try {
        await ports.exactStop(selection, record);
        if (current(token))
          publish({ notice: "Inspect the original run to confirm its current state" });
      } catch (error) {
        if (current(token)) publish({ error: safeCode(error, "SONG_RESPONSIBILITY_STOP_UNKNOWN") });
      } finally {
        if (current(token)) publish({ busy: false });
      }
    },
    async openConversation() {
      if (!current()) return;
      const token = stamp();
      try {
        await ports.openConversation?.(selection);
      } catch (error) {
        if (current(token))
          publish({ error: safeCode(error, "SONG_RESPONSIBILITY_NAVIGATION_UNAVAILABLE") });
      }
    },
    async openConnections() {
      if (!current()) return;
      const token = stamp();
      try {
        await ports.openConnections?.(selection);
      } catch (error) {
        if (current(token))
          publish({ error: safeCode(error, "SONG_RESPONSIBILITY_NAVIGATION_UNAVAILABLE") });
      }
    },
    async openSchedules() {
      if (!current()) return;
      const token = stamp();
      try {
        await ports.openSchedules?.(selection);
      } catch (error) {
        if (current(token))
          publish({ error: safeCode(error, "SONG_RESPONSIBILITY_NAVIGATION_UNAVAILABLE") });
      }
    },
  };
}
export type ResponsibilityModel = ReturnType<typeof createResponsibilityModel>;
