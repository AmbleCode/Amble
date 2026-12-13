// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { SelectedFile } from "@/attachments/selected-file";
import type { FileUploadInput, FileUploadSource } from "@getpaseo/client";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { prepareImageAttachmentsForSend } from "@/attachments/service";
import type { AgentProvider, ProviderOptions } from "@getpaseo/protocol/agent-types";
import type {
  ActiveTurnBehavior,
  AgentSnapshotPayload,
  ForgeSearchItem,
  UploadedFileAttachment,
} from "@getpaseo/protocol/messages";
import { AgentProviderSwitchError } from "@getpaseo/client/internal/daemon-client";
import type { StagedProviderSwitch } from "@/composer/provider-switch";
import type {
  AttachmentMetadata,
  ComposerAttachment,
  UserComposerAttachment,
} from "@/attachments/types";
import {
  isWorkspaceAttachment,
  userAttachmentsOnly,
} from "@/attachments/workspace-attachment-utils";
import {
  splitComposerAttachmentsForSubmit,
  type ComposerAttachmentSubmitFormat,
} from "@/composer/attachments/submit";
import {
  createPendingProviderSwitchItem,
  createUserMessage,
  generateMessageId,
  type ProviderSwitchItem,
  type UserMessageItem,
} from "@/types/stream";
import type { MessageSubmissionRejectionOutcome } from "@/composer/submission/model";
import type { PickedImageAttachmentInput } from "@/hooks/image-attachment-picker";
import { i18n } from "@/i18n/i18next";
import {
  buildTaskModePrompt,
  type TaskModeOrchestrationHint,
} from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode as PromptTaskModeId } from "@getpaseo/protocol/task-mode";
import { composerSubmissionText } from "./provider-commands";

export interface QueuedComposerMessage {
  id: string;
  text: string;
  attachments: ComposerAttachment[];
  taskMode?: PromptTaskModeId;
}

export interface AttachmentPersister {
  persistFromBlob: (input: {
    blob: Blob;
    mimeType: string;
    fileName: string | null;
  }) => Promise<AttachmentMetadata>;
  persistFromFileUri: (input: {
    uri: string;
    mimeType: string;
    fileName: string | null;
  }) => Promise<AttachmentMetadata>;
  persistFromDataUrl: (input: {
    dataUrl: string;
    mimeType: string;
    fileName: string | null;
  }) => Promise<AttachmentMetadata>;
  deleteAttachments: (metadata: AttachmentMetadata[]) => Promise<void> | void;
}

export interface ComposerSendClient {
  sendAgentMessage: (
    agentId: string,
    text: string,
    options: {
      reasoningSummary?: "auto" | "none";
      messageId: string;
      confirmRemoteAgent?: boolean;
      /** Task intent for this request; a host without the field ignores it. */
      taskMode?: PromptTaskModeId;
      activeTurnBehavior?: ActiveTurnBehavior;
      images?: Array<{ data: string; mimeType: string }>;
      attachments: ReturnType<typeof splitComposerAttachmentsForSubmit>["attachments"];
    },
  ) => Promise<unknown>;
  switchAgentProvider?: (
    agentId: string,
    options: {
      provider: AgentProvider;
      model?: string | null;
      modeId?: string | null;
      thinkingOptionId?: string | null;
      providerOptions?: ProviderOptions;
      text: string;
      messageId: string;
      images?: Array<{ data: string; mimeType: string }>;
      attachments?: ReturnType<typeof splitComposerAttachmentsForSubmit>["attachments"];
    },
  ) => Promise<{ agent?: AgentSnapshotPayload }>;
  uploadFile: (input: FileUploadInput) => Promise<{
    requestId: string;
    file: UploadedFileAttachment | null;
    error: string | null;
  }>;
  getLastServerInfoMessage: () => { features?: { uploadedImageAttachments?: boolean } } | null;
}

export interface ComposerCancelClient {
  cancelAgent: (agentId: string) => Promise<void> | void;
}

export interface MessageSubmissionWriter {
  begin: (
    agentId: string,
    message: UserMessageItem,
    options?: { providerSwitch?: ProviderSwitchItem },
  ) => void;
  accept: (agentId: string, clientMessageId: string) => void;
  reject: (agentId: string, clientMessageId: string) => MessageSubmissionRejectionOutcome;
}

export interface QueueWriter {
  read: (agentId: string) => QueuedComposerMessage[];
  write: (
    updater: (prev: Map<string, QueuedComposerMessage[]>) => Map<string, QueuedComposerMessage[]>,
  ) => void;
}

export async function pickAndPersistImages(input: {
  pickImages: () => Promise<PickedImageAttachmentInput[] | null>;
  persister: Pick<
    AttachmentPersister,
    "persistFromBlob" | "persistFromFileUri" | "persistFromDataUrl"
  >;
}): Promise<AttachmentMetadata[]> {
  const result = await input.pickImages();
  if (!result?.length) return [];
  return await Promise.all(
    result.map(async (picked) => {
      const fileName = picked.fileName ?? null;
      const mimeType = picked.mimeType;
      if (picked.source.kind === "blob") {
        return await input.persister.persistFromBlob({
          blob: picked.source.blob,
          mimeType,
          fileName,
        });
      }
      if (picked.source.kind === "data_url") {
        return await input.persister.persistFromDataUrl({
          dataUrl: picked.source.dataUrl,
          mimeType,
          fileName,
        });
      }
      return await input.persister.persistFromFileUri({
        uri: picked.source.uri,
        mimeType,
        fileName,
      });
    }),
  );
}

export async function uploadFileAttachments(input: {
  client: Pick<ComposerSendClient, "uploadFile">;
  files: SelectedFile[];
}): Promise<Extract<ComposerAttachment, { kind: "file" }>[]> {
  const result: Extract<ComposerAttachment, { kind: "file" }>[] = [];
  const prepared: FileUploadInput[] = [];
  const sources: FileUploadSource[] = [];

  const checkSize = (size: number, fileName: string) => {
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_UPLOAD_BYTES) {
      throw new Error(
        i18n.t("workspaceChrome.composer.errors.fileTooLarge", { size: "1 GiB", fileName }),
      );
    }
  };
  try {
    // Validate the whole selection before the first transfer. Stream real picker
    // sources; retain byte callers for existing integrations and older fixtures.
    for (const file of input.files) {
      if (file.byteSize !== undefined) checkSize(file.byteSize, file.fileName);
      if (file.open) {
        const source = await file.open();
        sources.push(source);
        checkSize(source.size, file.fileName);
        prepared.push({ fileName: file.fileName, mimeType: file.mimeType, source });
      } else {
        const bytes = await file.readBytes(MAX_FILE_UPLOAD_BYTES);
        checkSize(bytes.byteLength, file.fileName);
        prepared.push({ fileName: file.fileName, mimeType: file.mimeType, bytes });
      }
    }

    for (const file of prepared) {
      const response = await input.client.uploadFile(file);
      if (response.error || !response.file) {
        throw new Error(response.error ?? "Upload failed.");
      }
      result.push({ kind: "file", attachment: response.file });
    }
    return result;
  } finally {
    await Promise.allSettled(sources.map(async (source) => source.dispose?.()));
  }
}

export function removeComposerAttachmentAtIndex<T extends ComposerAttachment>(input: {
  attachments: T[];
  index: number;
  deleteAttachments: AttachmentPersister["deleteAttachments"];
}): T[] {
  const removed = input.attachments[input.index];
  if (removed?.kind === "image") {
    void input.deleteAttachments([removed.metadata]);
  }
  return input.attachments.filter((_, i) => i !== input.index);
}

export interface CancelComposerAgentInput {
  client: ComposerCancelClient | null;
  agentId: string;
  isAgentRunning: boolean;
  isCancellingAgent: boolean;
  isConnected: boolean;
}

export function cancelComposerAgent(input: CancelComposerAgentInput): Promise<void> | null {
  if (!input.isAgentRunning || input.isCancellingAgent) return null;
  if (!input.isConnected || !input.client) return null;
  try {
    return Promise.resolve(input.client.cancelAgent(input.agentId));
  } catch (error) {
    return Promise.reject(error);
  }
}

export interface DispatchComposerAgentMessageInput {
  reasoningSummary?: "auto" | "none";
  client: ComposerSendClient;
  agentId: string;
  text: string;
  /** Retain the queued submission's identity through retries. */
  messageId?: string;
  taskMode?: PromptTaskModeId;
  /** Per-run helper models for a Multitask send started from the Orchestrate sheet. */
  orchestration?: TaskModeOrchestrationHint;
  attachments: ComposerAttachment[];
  attachmentSubmitFormat?: ComposerAttachmentSubmitFormat;
  uploadImages?: (images: AttachmentMetadata[]) => Promise<UploadedFileAttachment[] | undefined>;
  submission: MessageSubmissionWriter;
  activeTurnBehavior?: ActiveTurnBehavior;
  activeTurnId?: string;
  currentProvider?: AgentProvider | null;
  currentModel?: string | null;
  stagedProviderSwitch?: StagedProviderSwitch | null;
  onProviderSwitchCommitted?: (agent: AgentSnapshotPayload | undefined) => void | Promise<void>;
  onProviderSwitchQueued?: () => void;
}

function buildPendingProviderSwitch(
  input: DispatchComposerAgentMessageInput,
  clientMessageId: string,
  timestamp: Date,
): ProviderSwitchItem | undefined {
  if (
    !input.stagedProviderSwitch ||
    !input.client.switchAgentProvider ||
    !input.currentProvider ||
    input.stagedProviderSwitch.provider === input.currentProvider
  ) {
    return undefined;
  }
  return createPendingProviderSwitchItem({
    clientMessageId,
    fromProvider: input.currentProvider,
    toProvider: input.stagedProviderSwitch.provider,
    fromModel: input.currentModel ?? null,
    toModel: input.stagedProviderSwitch.model,
    timestamp,
  });
}

function isQueuedDeliveryResult(result: unknown): boolean {
  return (
    typeof result === "object" &&
    result !== null &&
    "deliveryStatus" in result &&
    result.deliveryStatus === "queued"
  );
}

interface DeliverComposerMessageInput {
  request: DispatchComposerAgentMessageInput;
  clientMessageId: string;
  text: string;
  taskMode: PromptTaskModeId;
  attachments: ReturnType<typeof splitComposerAttachmentsForSubmit>["attachments"];
  imagePayload: {
    images?: Array<{ data: string; mimeType: string }>;
    attachments?: ReturnType<typeof splitComposerAttachmentsForSubmit>["attachments"];
  };
  activeTurnBehavior?: ActiveTurnBehavior;
  activeTurnId?: string;
}

/** Sends a prepared message, through the provider switch when one is staged. */
async function deliverComposerMessage(details: DeliverComposerMessageInput): Promise<void> {
  const { request, clientMessageId, text, taskMode, attachments, imagePayload } = details;
  if (request.stagedProviderSwitch && request.client.switchAgentProvider) {
    const result = await request.client.switchAgentProvider(request.agentId, {
      provider: request.stagedProviderSwitch.provider,
      model: request.stagedProviderSwitch.model,
      modeId: request.stagedProviderSwitch.modeId,
      thinkingOptionId: request.stagedProviderSwitch.thinkingOptionId,
      providerOptions: request.stagedProviderSwitch.providerOptions,
      text: request.text,
      messageId: clientMessageId,
      ...(imagePayload.images ? { images: imagePayload.images } : {}),
      attachments: [...attachments, ...(imagePayload.attachments ?? [])],
    });
    if (isQueuedDeliveryResult(result)) {
      request.submission.reject(request.agentId, clientMessageId);
      request.onProviderSwitchQueued?.();
      return;
    }
    request.submission.accept(request.agentId, clientMessageId);
    await request.onProviderSwitchCommitted?.(result.agent);
    return;
  }
  const result = await request.client.sendAgentMessage(request.agentId, text, {
    ...(request.reasoningSummary !== undefined
      ? { reasoningSummary: request.reasoningSummary }
      : {}),
    messageId: clientMessageId,
    confirmRemoteAgent: true,
    // The mode travels as a field so the host records what the person asked for.
    taskMode,
    ...(details.activeTurnBehavior ? { activeTurnBehavior: details.activeTurnBehavior } : {}),
    ...(imagePayload.images ? { images: imagePayload.images } : {}),
    attachments: [...attachments, ...(imagePayload.attachments ?? [])],
  });
  if (isQueuedDeliveryResult(result)) {
    request.submission.reject(request.agentId, clientMessageId);
    return;
  }
  request.submission.accept(request.agentId, clientMessageId);
}

export async function dispatchComposerAgentMessage(
  input: DispatchComposerAgentMessageInput,
): Promise<void> {
  const wirePayload = splitComposerAttachmentsForSubmit(input.attachments, {
    format: input.attachmentSubmitFormat,
  });
  const taskMode = input.taskMode ?? "agent";
  const {
    messageId: clientMessageId,
    text,
    attachments,
    activeTurnBehavior,
    activeTurnId,
  } = {
    messageId: input.messageId ?? generateMessageId(),
    // COMPAT(taskMode): `text` still carries the guidance so a host without the field
    // behaves the same. Remove the framing after 2027-03-25.
    text: buildTaskModePrompt({
      mode: taskMode,
      text: input.text,
      ...(input.orchestration ? { orchestration: input.orchestration } : {}),
    }),
    attachments: wirePayload.attachments,
    activeTurnBehavior: input.activeTurnBehavior,
    activeTurnId: input.activeTurnId,
  };
  const timestamp = new Date();
  const userMessage = createUserMessage({
    clientMessageId,
    text,
    timestamp,
    images: wirePayload.images,
    attachments,
    ...(activeTurnBehavior === "steer" && activeTurnId && !input.stagedProviderSwitch
      ? { turnId: activeTurnId }
      : {}),
  });
  const pendingProviderSwitch = buildPendingProviderSwitch(input, clientMessageId, timestamp);
  let began = false;
  try {
    input.submission.begin(
      input.agentId,
      userMessage,
      pendingProviderSwitch ? { providerSwitch: pendingProviderSwitch } : undefined,
    );
    began = true;
    const imagePayload = input.uploadImages
      ? { attachments: await input.uploadImages(wirePayload.images) }
      : await prepareImageAttachmentsForSend({
          client: input.client,
          images: wirePayload.images,
        });
    await deliverComposerMessage({
      request: input,
      clientMessageId,
      text,
      taskMode,
      attachments,
      imagePayload,
      activeTurnBehavior,
      activeTurnId,
    });
  } catch (error) {
    if (began) input.submission.reject(input.agentId, clientMessageId);
    if (error instanceof AgentProviderSwitchError && error.agent) {
      await input.onProviderSwitchCommitted?.(error.agent);
    }
    throw error;
  }
}

export interface QueueComposerMessageInput {
  agentId: string;
  text: string;
  attachments: ComposerAttachment[];
  queue: QueueWriter;
  taskMode?: PromptTaskModeId;
}

export interface QueueComposerMessageResult {
  queued: QueuedComposerMessage | null;
}

export function queueComposerMessage(input: QueueComposerMessageInput): QueueComposerMessageResult {
  const trimmed = composerSubmissionText(input.text);
  if (!trimmed && input.attachments.length === 0) {
    return { queued: null };
  }
  const item: QueuedComposerMessage = {
    id: generateMessageId(),
    text: trimmed,
    attachments: input.attachments,
    ...(input.taskMode ? { taskMode: input.taskMode } : {}),
  };
  input.queue.write((prev) => {
    const next = new Map(prev);
    next.set(input.agentId, [...(prev.get(input.agentId) ?? []), item]);
    return next;
  });
  return { queued: item };
}

export interface EditQueuedComposerMessageInput {
  agentId: string;
  messageId: string;
  queue: QueueWriter;
}

export interface EditQueuedComposerMessageResult {
  text: string;
  attachments: UserComposerAttachment[];
  taskMode?: PromptTaskModeId;
}

export function editQueuedComposerMessage(
  input: EditQueuedComposerMessageInput,
): EditQueuedComposerMessageResult | null {
  const item = removeQueuedComposerMessage(input);
  if (!item) return null;
  return {
    text: item.text,
    attachments: userAttachmentsOnly(item.attachments),
    ...(item.taskMode ? { taskMode: item.taskMode } : {}),
  };
}

export function removeQueuedComposerMessage(
  input: EditQueuedComposerMessageInput,
): QueuedComposerMessage | null {
  const item = input.queue.read(input.agentId).find((q) => q.id === input.messageId);
  if (!item) return null;
  input.queue.write((prev) => {
    const next = new Map(prev);
    next.set(
      input.agentId,
      (prev.get(input.agentId) ?? []).filter((q) => q.id !== input.messageId),
    );
    return next;
  });
  return item;
}

/**
 * Moves a queued message one place earlier (-1) or later (1). The queue sends from its head, so
 * this is the send order. Returns false when there is nowhere to move it.
 */
export function moveQueuedComposerMessage(
  input: EditQueuedComposerMessageInput & { offset: -1 | 1 },
): boolean {
  const current = input.queue.read(input.agentId);
  const from = current.findIndex((queued) => queued.id === input.messageId);
  const to = from + input.offset;
  if (from < 0 || to < 0 || to >= current.length) return false;
  input.queue.write((prev) => {
    const next = new Map(prev);
    const items = [...(prev.get(input.agentId) ?? [])];
    [items[from], items[to]] = [items[to]!, items[from]!];
    next.set(input.agentId, items);
    return next;
  });
  return true;
}

export interface SendQueuedComposerMessageNowInput {
  agentId: string;
  messageId: string;
  queue: QueueWriter;
  submitMessage: (input: {
    messageId: string;
    text: string;
    attachments: ComposerAttachment[];
    taskMode?: PromptTaskModeId;
  }) => Promise<void>;
  failedToSendMessage?: string;
}

export type SendQueuedComposerMessageNowResult =
  | { status: "missing" }
  | { status: "submitted" }
  | { status: "failed"; errorMessage: string };

export async function sendQueuedComposerMessageNow(
  input: SendQueuedComposerMessageNowInput,
): Promise<SendQueuedComposerMessageNowResult> {
  const original = input.queue.read(input.agentId);
  const index = original.findIndex((queued) => queued.id === input.messageId);
  const item = original[index];
  if (!item) return { status: "missing" };
  input.queue.write((prev) => {
    const next = new Map(prev);
    next.set(
      input.agentId,
      (prev.get(input.agentId) ?? []).filter((q) => q.id !== input.messageId),
    );
    return next;
  });
  try {
    await input.submitMessage({
      messageId: item.id,
      text: item.text,
      attachments: item.attachments,
      ...(item.taskMode ? { taskMode: item.taskMode } : {}),
    });
    return { status: "submitted" };
  } catch (error) {
    input.queue.write((prev) => {
      const next = new Map(prev);
      const remaining = prev.get(input.agentId) ?? [];
      if (remaining.some((queued) => queued.id === item.id)) return prev;
      const preceding = new Set(original.slice(0, index).map((queued) => queued.id));
      const restored = [...remaining];
      const restoreAt = remaining.findLastIndex((queued) => preceding.has(queued.id)) + 1;
      restored.splice(restoreAt, 0, item);
      next.set(input.agentId, restored);
      return next;
    });
    return {
      status: "failed",
      errorMessage:
        error instanceof Error
          ? error.message
          : (input.failedToSendMessage ?? i18n.t("composer.errors.failedToSend")),
    };
  }
}

export interface OpenComposerAttachmentInput {
  attachment: ComposerAttachment;
  setLightboxMetadata: (metadata: AttachmentMetadata) => void;
  openWorkspaceAttachment: (input: { attachment: ComposerAttachment }) => boolean;
  openExternalUrl: (url: string) => void;
}

export function openComposerAttachment(input: OpenComposerAttachmentInput): void {
  if (input.attachment.kind === "image") {
    input.setLightboxMetadata(input.attachment.metadata);
    return;
  }
  if (input.attachment.kind === "file" || input.attachment.kind === "workspace_file") {
    return;
  }
  if (isWorkspaceAttachment(input.attachment)) {
    input.openWorkspaceAttachment({ attachment: input.attachment });
    return;
  }
  if (input.attachment.kind === "agent_attachment") {
    const wire = input.attachment.attachment;
    if ("url" in wire && typeof wire.url === "string") input.openExternalUrl(wire.url);
    return;
  }
  input.openExternalUrl(input.attachment.item.url);
}

export function buildForgeAttachment(item: ForgeSearchItem): UserComposerAttachment {
  return item.kind === "change_request"
    ? { kind: "forge_change_request", item }
    : { kind: "forge_issue", item };
}

function isForgeAttachment(
  attachment: UserComposerAttachment,
): attachment is Extract<
  UserComposerAttachment,
  { kind: "forge_issue" | "forge_change_request" | "github_issue" | "github_pr" }
> {
  return (
    attachment.kind === "forge_issue" ||
    attachment.kind === "forge_change_request" ||
    // COMPAT(githubAttachmentKinds): accept legacy persisted attachment kinds
    // until 2027-01-17, when supported floors are >= v0.2.0 and old drafts no
    // longer require them.
    attachment.kind === "github_issue" ||
    attachment.kind === "github_pr"
  );
}

export function toggleForgeAttachment(
  current: UserComposerAttachment[],
  item: ForgeSearchItem,
): UserComposerAttachment[] {
  const matches = (attachment: UserComposerAttachment) =>
    isForgeAttachment(attachment) &&
    attachment.item.kind === item.kind &&
    attachment.item.number === item.number;
  if (current.some(matches)) {
    return current.filter((attachment) => !matches(attachment));
  }
  return [...current, buildForgeAttachment(item)];
}

interface ToggleForgeAttachmentFromPickerInput {
  current: UserComposerAttachment[];
  item: ForgeSearchItem;
  markForgeAttachmentRemoved: (attachment: UserComposerAttachment) => void;
}

export function toggleForgeAttachmentFromPicker({
  current,
  item,
  markForgeAttachmentRemoved,
}: ToggleForgeAttachmentFromPickerInput): UserComposerAttachment[] {
  const existingAttachment = current.find(
    (attachment) =>
      isForgeAttachment(attachment) &&
      attachment.item.kind === item.kind &&
      attachment.item.number === item.number,
  );
  if (existingAttachment) {
    markForgeAttachmentRemoved(existingAttachment);
  }
  return toggleForgeAttachment(current, item);
}

export function findForgeItemByOption(
  items: readonly ForgeSearchItem[],
  optionId: string,
): ForgeSearchItem | undefined {
  return items.find((candidate) => `${candidate.kind}:${candidate.number}` === optionId);
}

export function isAttachmentSelectedForForgeItem(
  current: readonly ComposerAttachment[],
  item: ForgeSearchItem,
): boolean {
  return userAttachmentsOnly(current).some(
    (attachment) =>
      isForgeAttachment(attachment) &&
      attachment.item.kind === item.kind &&
      attachment.item.number === item.number,
  );
}
