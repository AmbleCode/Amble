import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SelectedFile } from "@/attachments/selected-file";
import {
  CONVERSATION_FILE_MAX_BYTES,
  readConversationExport,
  type ConversationFileResult,
} from "./intake";
import {
  buildConversationHandoffPrompt,
  CONVERSATION_CONTEXT_MAX_CHARS,
  parseConversationInput,
  CONVERSATION_REQUEST_MAX_CHARS,
  prepareConversationContext,
  type ConversationParseResult,
  type ConversationSource,
} from "./parse";

export type ConversationHandoffClient = Pick<DaemonClient, "createAgent">;
export interface HandoffTarget {
  cwd: string;
  label: string;
  workspaceId?: string;
}
export interface HandoffProvider {
  provider: AgentProvider;
  label: string;
}
export interface HandoffModelInputs {
  client: ConversationHandoffClient | null;
  active: boolean;
  providers: readonly HandoffProvider[];
  targets: readonly HandoffTarget[];
  catalogStatus?: "ready" | "loading" | "unsupported";
  /** Injected so retries can reuse the existing create owner's idempotency key. */
  createKey?: () => string;
}
export interface HandoffState {
  input: string;
  inputRevision: number;
  filePending: boolean;
  fileName: string | null;
  fileResult: ConversationFileResult | null;
  source: ConversationSource;
  parsed: ConversationParseResult | null;
  conversationId: string | null;
  context: string;
  contextRevision: number;
  request: string;
  truncated: boolean;
  provider: HandoffProvider | null;
  target: HandoffTarget | null;
  pending: boolean;
  failure: "createFailed" | "contextTooLarge" | "requestTooLarge" | null;
}

/** Explicit snapshots keep render derivations responsive to edits and catalog updates. */
export function canSubmitConversationHandoff(state: HandoffState, inputs: HandoffModelInputs) {
  return Boolean(
    inputs.active &&
    inputs.client &&
    (inputs.catalogStatus ?? "ready") === "ready" &&
    !state.pending &&
    !state.filePending &&
    state.fileResult?.status !== "invalid" &&
    inputs.providers.some((row) => row.provider === state.provider?.provider) &&
    inputs.targets.some(
      (row) => row.cwd === state.target?.cwd && row.workspaceId === state.target?.workspaceId,
    ) &&
    state.parsed?.status === "ready" &&
    state.conversationId &&
    state.context.trim() &&
    state.context.length <= CONVERSATION_CONTEXT_MAX_CHARS &&
    state.request.trim() &&
    state.request.length <= CONVERSATION_REQUEST_MAX_CHARS,
  );
}

export function conversationHandoffPrompt(state: HandoffState) {
  if (state.parsed?.status !== "ready") return null;
  const conversation = state.parsed.conversations.find((row) => row.id === state.conversationId);
  return conversation
    ? buildConversationHandoffPrompt({
        source: conversation.source,
        title: conversation.title,
        context: state.context,
        request: state.request,
      })
    : null;
}

export function openConversationHandoff(inputs: HandoffModelInputs) {
  let currentInputs = inputs;
  let closed = false;
  let submissionKey: string | null = null;
  let importGeneration = 0;
  const listeners = new Set<() => void>();
  let state: HandoffState = {
    input: "",
    inputRevision: 0,
    filePending: false,
    fileName: null,
    fileResult: null,
    source: "chatgpt",
    parsed: null,
    conversationId: null,
    context: "",
    contextRevision: 0,
    request: "",
    truncated: false,
    provider: inputs.providers[0] ?? null,
    target: inputs.targets.length === 1 ? inputs.targets[0]! : null,
    pending: false,
    failure: null,
  };
  const publish = (next: Partial<HandoffState>) => {
    if (closed) return;
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const edit = (next: Partial<HandoffState>) => {
    submissionKey = null;
    publish(next);
  };
  const validationFailure = (context: string, request: string): HandoffState["failure"] => {
    if (context.length > CONVERSATION_CONTEXT_MAX_CHARS) return "contextTooLarge";
    if (request.length > CONVERSATION_REQUEST_MAX_CHARS) return "requestTooLarge";
    return null;
  };
  const chooseConversation = (id: string) => {
    if (state.pending || state.filePending || state.parsed?.status !== "ready") return;
    const conversation = state.parsed.conversations.find((row) => row.id === id);
    if (!conversation) return;
    edit({
      conversationId: id,
      ...prepareConversationContext(conversation.transcript),
      contextRevision: state.contextRevision + 1,
      failure: null,
    });
  };
  const canSubmit = () => !closed && canSubmitConversationHandoff(state, currentInputs);
  const previewPrompt = () => conversationHandoffPrompt(state);
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** React can reattach the same model during effect replay. */
    activate: () => {
      closed = false;
    },
    close: () => {
      closed = true;
      importGeneration++;
      state = { ...state, filePending: false };
      listeners.clear();
    },
    applyInputs: (next: HandoffModelInputs) => {
      if (state.filePending && (!next.active || next.client !== currentInputs.client)) {
        importGeneration++;
        publish({ filePending: false });
      }
      currentInputs = next;
      // Availability updates must not silently redirect a reviewed request. Keep
      // its selected destination visible, but require current availability to send.
      publish({
        provider: state.provider ?? next.providers[0] ?? null,
        target: state.target ?? (next.targets.length === 1 ? next.targets[0]! : null),
      });
    },
    setInput: (input: string) => {
      if (!state.pending && !state.filePending)
        edit({
          input,
          fileName: null,
          fileResult: null,
          parsed: null,
          conversationId: null,
          context: "",
          truncated: false,
          failure: null,
        });
    },
    setSource: (source: ConversationSource) => {
      if (!state.pending && !state.filePending)
        edit({
          source,
          parsed: null,
          conversationId: null,
          context: "",
          fileName: null,
          fileResult: null,
          failure: null,
        });
    },
    setRequest: (request: string) => {
      if (!state.pending && !state.filePending)
        edit({ request, failure: validationFailure(state.context, request) });
    },
    setContext: (context: string) => {
      if (!state.pending && !state.filePending)
        edit({ context, failure: validationFailure(context, state.request) });
    },
    setProvider: (provider: string) => {
      if (!state.pending && !state.filePending)
        edit({
          provider: currentInputs.providers.find((row) => row.provider === provider) ?? null,
        });
    },
    setTarget: (cwd: string) => {
      if (!state.pending && !state.filePending)
        edit({ target: currentInputs.targets.find((row) => row.cwd === cwd) ?? null });
    },
    review: () => {
      if (state.pending || state.filePending) return;
      const parsed = parseConversationInput(state.input, state.source);
      publish({
        parsed,
        conversationId: null,
        context: "",
        fileName: null,
        fileResult: null,
        failure: null,
      });
      if (parsed.status === "ready") chooseConversation(parsed.conversations[0]!.id);
    },
    importFile: async (pick: () => Promise<SelectedFile[] | null>): Promise<void> => {
      if (closed || !currentInputs.active || state.pending || state.filePending) return;
      const generation = ++importGeneration;
      const originalClient = currentInputs.client;
      const originalTargets = currentInputs.targets;
      const source = state.source;
      const current = () =>
        !closed &&
        importGeneration === generation &&
        currentInputs.active &&
        currentInputs.client === originalClient &&
        (originalTargets.length === 0 ||
          currentInputs.targets.some((target) =>
            originalTargets.some(
              (original) =>
                target.cwd === original.cwd && target.workspaceId === original.workspaceId,
            ),
          ));
      publish({ filePending: true, fileResult: null });
      try {
        const files = await pick();
        if (!current() || !files?.length) return;
        if (files.length !== 1) {
          publish({ fileResult: { status: "invalid", code: "unsupportedFile" } });
          return;
        }
        const file = files[0]!;
        if (file.byteSize !== undefined && file.byteSize > CONVERSATION_FILE_MAX_BYTES) {
          publish({ fileResult: { status: "invalid", code: "fileTooLarge" } });
          return;
        }
        const bytes = await file.readBytes(CONVERSATION_FILE_MAX_BYTES);
        if (!current()) return;
        const result = readConversationExport(bytes, file.fileName, source);
        publish({ fileResult: result });
        if (result.status === "ready") {
          edit({
            input: "",
            inputRevision: state.inputRevision + 1,
            parsed: result.parsed,
            fileName: file.fileName.split(/[\\/]/).pop()!.slice(0, 160),
            conversationId: null,
            context: "",
            filePending: false,
            failure: null,
          });
          chooseConversation(result.parsed.conversations[0]!.id);
        }
      } catch (error) {
        if (current())
          publish({
            fileResult: {
              status: "invalid",
              code:
                error instanceof Error && error.name === "SelectedFileTooLargeError"
                  ? "fileTooLarge"
                  : "readFailed",
            },
          });
      } finally {
        if (!closed && importGeneration === generation) publish({ filePending: false });
      }
    },
    chooseConversation,
    canSubmit,
    previewPrompt,
    submit: async (): Promise<Awaited<
      ReturnType<ConversationHandoffClient["createAgent"]>
    > | null> => {
      if (
        !canSubmit() ||
        !state.provider ||
        !state.target ||
        state.parsed?.status !== "ready" ||
        !currentInputs.client
      )
        return null;
      const conversation = state.parsed.conversations.find(
        (row) => row.id === state.conversationId,
      );
      if (!conversation) return null;
      const target = state.target;
      const client = currentInputs.client;
      submissionKey ??= currentInputs.createKey?.() ?? globalThis.crypto.randomUUID();
      const initialPrompt = previewPrompt()!;
      publish({ pending: true, failure: null });
      try {
        const agent = await client.createAgent({
          config: { provider: state.provider.provider, cwd: target.cwd },
          ...(target.workspaceId ? { workspaceId: target.workspaceId } : {}),
          initialPrompt,
          confirmRemoteAgent: true,
          idempotencyKey: submissionKey,
        });
        return !closed &&
          currentInputs.active &&
          currentInputs.client === client &&
          currentInputs.targets.some(
            (row) => row.cwd === target.cwd && row.workspaceId === target.workspaceId,
          )
          ? agent
          : null;
      } catch {
        publish({ failure: "createFailed" });
        return null;
      } finally {
        publish({ pending: false });
      }
    },
  };
}
export type ConversationHandoffModel = ReturnType<typeof openConversationHandoff>;
