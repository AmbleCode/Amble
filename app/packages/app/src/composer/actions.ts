// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { SelectedFile } from "@/attachments/selected-file";
import type { FileUploadInput, FileUploadSource } from "@getpaseo/client";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { prepareImageAttachmentsForSend, withRetainedAttachments } from "@/attachments/service";
import type { AgentProvider, ProviderOptions } from "@getpaseo/protocol/agent-types";
import { optimisticEnqueueAgentMessage } from "@/agent-queue";
import type { SyncClient } from "@/sync";
import type {
  ActiveTurnBehavior,
  AgentActiveTurnBehavior,
  AgentAttachment,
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
import { isWorkspaceAttachment } from "@/attachments/workspace-attachment-utils";
import { forgeItemKey } from "@/composer/attachments/forge-item-key";
import {
  splitComposerAttachmentsForSubmit,
  type ComposerAttachmentSubmitFormat,
} from "@/composer/attachments/submit";
import {
  createPendingProviderSwitchItem,
  createUserMessage,
  generateMessageId,
  toDaemonUploadedImageAttachments,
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
      activeTurnBehavior?: AgentActiveTurnBehavior;
      /** The behaviour is the Send setting, so the host's saved `/busy` default wins. */
      behaviorFromSettings?: boolean;
      queuedMessage?: { deviceName?: string; insertBeforeId?: string; editedBy?: string };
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
      activeTurnBehavior?: "queue";
    },
  ) => Promise<{ agent?: AgentSnapshotPayload }>;
  uploadFile: (input: FileUploadInput) => Promise<{
    requestId: string;
    file: UploadedFileAttachment | null;
    error: string | null;
  }>;
  getLastServerInfoMessage: () => { features?: { uploadedImageAttachments?: boolean } } | null;
  sync?: SyncClient["sync"];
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
  /** Reports each file the host accepted, so a later failure does not lose the earlier ones. */
  onUploaded?: (attachment: Extract<ComposerAttachment, { kind: "file" }>) => void;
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
      const attachment = { kind: "file" as const, attachment: response.file };
      result.push(attachment);
      input.onUploaded?.(attachment);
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
  isConnected: boolean;
}

export function cancelComposerAgent(input: CancelComposerAgentInput): Promise<void> | null {
  if (!input.isAgentRunning) return null;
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
  /** `activeTurnBehavior` is the Send setting rather than a choice for this message. */
  behaviorFromSettings?: boolean;
  activeTurnId?: string;
  currentProvider?: AgentProvider | null;
  currentModel?: string | null;
  stagedProviderSwitch?: StagedProviderSwitch | null;
  waitForAgentArchiveSettled?: () => Promise<void>;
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
    ...(request.behaviorFromSettings ? { behaviorFromSettings: true } : {}),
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
  const sent = separateUploadedImages(attachments);
  const userMessage = createUserMessage({
    clientMessageId,
    text,
    timestamp,
    images: [...wirePayload.images, ...sent.images],
    attachments: sent.attachments,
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
    await input.waitForAgentArchiveSettled?.();
    const imagePayload = await prepareImagePayload(input, wirePayload.images);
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

async function prepareImagePayload(
  input: Pick<DispatchComposerAgentMessageInput, "client" | "uploadImages">,
  images: AttachmentMetadata[],
) {
  return await withRetainedAttachments(images, async () => {
    if (input.uploadImages) return { attachments: await input.uploadImages(images) };
    return await prepareImageAttachmentsForSend({ client: input.client, images });
  });
}

/** Images the host already holds render as images, the way its timeline echo does. */
function separateUploadedImages(attachments: AgentAttachment[]) {
  const uploads: UploadedFileAttachment[] = [];
  const rest: AgentAttachment[] = [];
  for (const attachment of attachments) {
    if (attachment.type === "uploaded_file" && attachment.role === "image") {
      uploads.push(attachment);
    } else {
      rest.push(attachment);
    }
  }
  const images = toDaemonUploadedImageAttachments(
    uploads.map(({ id, fileName, mimeType, size, path }) => ({
      id,
      fileName,
      mimeType,
      size,
      path,
    })),
  );
  return { images: images ?? [], attachments: rest };
}

function buildOptimisticQueueItem(input: {
  messageId: string;
  text: string;
  wirePayload: ReturnType<typeof splitComposerAttachmentsForSubmit>;
  stagedProviderSwitch: StagedProviderSwitch | null | undefined;
  canSwitchProvider: boolean;
}) {
  const attachments: AgentAttachment[] = [
    ...input.wirePayload.attachments,
    ...input.wirePayload.images.map(
      (image): UploadedFileAttachment => ({
        type: "uploaded_file",
        id: image.id,
        fileName: image.fileName ?? "image",
        mimeType: image.mimeType,
        size: 0,
        path: "",
        role: "image",
      }),
    ),
  ];
  const sw = input.canSwitchProvider ? input.stagedProviderSwitch : null;
  const providerSwitch = sw
    ? {
        provider: sw.provider,
        ...(sw.model !== null ? { model: sw.model } : {}),
        ...(sw.modeId !== null ? { modeId: sw.modeId } : {}),
        ...(sw.thinkingOptionId !== null ? { thinkingOptionId: sw.thinkingOptionId } : {}),
        ...(sw.providerOptions ? { providerOptions: sw.providerOptions } : {}),
      }
    : undefined;
  return {
    id: input.messageId,
    enqueuedAt: new Date().toISOString(),
    text: input.text,
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(providerSwitch ? { providerSwitch } : {}),
    sender: { kind: "user" as const },
    held: false,
    state: "queued" as const,
  };
}

export type EnqueueComposerAgentMessageInput = Omit<
  DispatchComposerAgentMessageInput,
  | "submission"
  | "activeTurnBehavior"
  | "activeTurnId"
  | "onProviderSwitchCommitted"
  | "reasoningSummary"
> & {
  /** Queued because of the Send setting rather than a choice for this message. */
  behaviorFromSettings?: boolean;
  /** Kept beside the message by a host with `queuedMessageDetails`. */
  queuedMessage?: { deviceName?: string; insertBeforeId?: string; editedBy?: string };
};

function settingMark(input: { behaviorFromSettings?: boolean }): { behaviorFromSettings?: true } {
  return input.behaviorFromSettings ? { behaviorFromSettings: true } : {};
}

/** The host's saved `/busy` default may send at once what was asked to queue: no row then. */
function settleQueuedRow(
  optimistic: { commit(): void; rollback(): void } | null,
  receipt: unknown,
): void {
  if ((receipt as { sentNow?: boolean } | undefined)?.sentNow) optimistic?.rollback();
  else optimistic?.commit();
}

/**
 * Hands a message to the host's queue. The timeline gets no row until the host dispatches it;
 * until then the queue track shows it optimistically while the send is in flight. A staged
 * provider switch goes with the message: the host switches when the message's turn comes.
 */
export async function enqueueComposerAgentMessage(
  input: EnqueueComposerAgentMessageInput,
): Promise<void> {
  const body = composerSubmissionText(input.text);
  if (!body && input.attachments.length === 0) return;
  const taskMode = input.taskMode ?? "agent";
  const text = buildTaskModePrompt({
    mode: taskMode,
    text: body,
    ...(input.orchestration ? { orchestration: input.orchestration } : {}),
  });
  const wirePayload = splitComposerAttachmentsForSubmit(input.attachments, {
    format: input.attachmentSubmitFormat,
  });
  const messageId = input.messageId ?? generateMessageId();
  const optimistic = input.client.sync
    ? optimisticEnqueueAgentMessage(
        { sync: input.client.sync },
        input.agentId,
        buildOptimisticQueueItem({
          messageId,
          text,
          wirePayload,
          stagedProviderSwitch: input.stagedProviderSwitch,
          canSwitchProvider: Boolean(input.client.switchAgentProvider),
        }),
      )
    : null;
  try {
    await input.waitForAgentArchiveSettled?.();
    const imagePayload = await prepareImagePayload(input, wirePayload.images);
    const queued = {
      messageId,
      activeTurnBehavior: "queue" as const,
      ...(imagePayload.images ? { images: imagePayload.images } : {}),
      attachments: [...wirePayload.attachments, ...(imagePayload.attachments ?? [])],
    };
    if (input.stagedProviderSwitch && input.client.switchAgentProvider) {
      await input.client.switchAgentProvider(input.agentId, {
        ...input.stagedProviderSwitch,
        ...queued,
        text,
      });
      optimistic?.commit();
      input.onProviderSwitchQueued?.();
      return;
    }
    const receipt = await input.client.sendAgentMessage(input.agentId, text, {
      ...queued,
      ...settingMark(input),
      confirmRemoteAgent: true,
      // The ordinary mode needs no field; a host queue refuses the others it cannot keep.
      ...(taskMode !== "agent" ? { taskMode } : {}),
      ...(input.queuedMessage ? { queuedMessage: input.queuedMessage } : {}),
    });
    settleQueuedRow(optimistic, receipt);
  } catch (error) {
    optimistic?.rollback();
    throw error;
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
  if (input.attachment.kind === "agent_attachment") {
    // An uploaded image opens through its pill, which holds the downloaded copy.
    if ("url" in input.attachment.attachment) {
      input.openExternalUrl(input.attachment.attachment.url);
    }
    return;
  }
  if (isWorkspaceAttachment(input.attachment)) {
    input.openWorkspaceAttachment({ attachment: input.attachment });
    return;
  }
  input.openExternalUrl(input.attachment.item.url);
}

export function buildForgeAttachment(item: ForgeSearchItem): UserComposerAttachment {
  return item.kind === "change_request"
    ? { kind: "forge_change_request", item }
    : { kind: "forge_issue", item };
}

export function toggleForgeAttachment(
  current: UserComposerAttachment[],
  item: ForgeSearchItem,
): UserComposerAttachment[] {
  const matches = (attachment: UserComposerAttachment) => isSameForgeItem(attachment, item);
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
  const existingAttachment = current.find((attachment) => isSameForgeItem(attachment, item));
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
  return current.some((attachment) => isSameForgeItem(attachment, item));
}

function isSameForgeItem(attachment: ComposerAttachment, item: ForgeSearchItem): boolean {
  return forgeItemKey(attachment) === `${item.kind}:${item.number}`;
}
