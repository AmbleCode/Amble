import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import type { AttachmentMetadata } from "@/attachments/types";
import type { StreamItem, UserMessageInlineImageAttachment, UserMessageItem } from "@/types/stream";
import type {
  AgentArtifactGenerated,
  AgentArtifactScreenshot,
  AgentArtifactSources,
  AgentArtifactUpload,
} from "./projection";
import { collectGeneratedArtifacts } from "./generated";

const RECORDING_MIME_TYPE = /^(?:audio|video)\//i;

export function isRecordingMimeType(mimeType: string): boolean {
  return RECORDING_MIME_TYPE.test(mimeType);
}

function screenshotFromMetadata(metadata: AttachmentMetadata): AgentArtifactScreenshot {
  return {
    id: metadata.id,
    label: metadata.fileName ?? "Screenshot",
    metadata,
    capturedAt: metadata.createdAt,
  };
}

function screenshotFromInlineImage(
  image: UserMessageInlineImageAttachment,
): AgentArtifactScreenshot {
  return {
    id: image.id,
    label: "Screenshot",
    dataUri: `data:${image.mimeType};base64,${image.data}`,
  };
}

function uploadFromAttachment(attachment: UploadedFileAttachment): AgentArtifactUpload {
  return {
    id: attachment.id,
    label: attachment.fileName,
    mimeType: attachment.mimeType,
    byteSize: attachment.size,
    path: attachment.path,
  };
}

interface ArtifactAccumulator {
  generated: AgentArtifactGenerated[];
  screenshots: AgentArtifactScreenshot[];
  recordings: AgentArtifactUpload[];
  files: AgentArtifactUpload[];
  seen: Set<string>;
}

function createAccumulator(): ArtifactAccumulator {
  return { generated: [], screenshots: [], recordings: [], files: [], seen: new Set() };
}

function addUpload(accumulator: ArtifactAccumulator, attachment: UploadedFileAttachment): void {
  if (accumulator.seen.has(attachment.id)) return;
  accumulator.seen.add(attachment.id);
  const upload = uploadFromAttachment(attachment);
  if (isRecordingMimeType(attachment.mimeType)) {
    accumulator.recordings.push(upload);
    return;
  }
  accumulator.files.push(upload);
}

function addScreenshot(accumulator: ArtifactAccumulator, metadata: AttachmentMetadata): void {
  if (accumulator.seen.has(metadata.id)) return;
  accumulator.seen.add(metadata.id);
  accumulator.screenshots.push(screenshotFromMetadata(metadata));
}

function addInlineScreenshot(
  accumulator: ArtifactAccumulator,
  image: UserMessageInlineImageAttachment,
): void {
  if (accumulator.seen.has(image.id)) return;
  accumulator.seen.add(image.id);
  accumulator.screenshots.push(screenshotFromInlineImage(image));
}

function userMessageHasLinkedArtifacts(message: UserMessageItem): boolean {
  return (
    (message.images?.length ?? 0) > 0 ||
    (message.inlineImages?.length ?? 0) > 0 ||
    (message.attachments?.some((attachment) => attachment.type === "uploaded_file") ?? false)
  );
}

/**
 * True when the stream carries at least one artifact this feature lists. Cached per
 * stream array so unrelated store updates do not rescan a long transcript.
 */
const linkedArtifactPresenceCache = new WeakMap<
  readonly StreamItem[],
  {
    workspaceRoot: string | undefined;
    hasArtifacts: boolean;
  }
>();

export function streamHasLinkedArtifacts(
  items: readonly StreamItem[] | undefined,
  workspaceRoot?: string,
): boolean {
  if (!items || items.length === 0) return false;
  const cached = linkedArtifactPresenceCache.get(items);
  if (cached && cached.workspaceRoot === workspaceRoot) return cached.hasArtifacts;
  const hasArtifacts = items.some(
    (item) =>
      (item.kind === "user_message" && userMessageHasLinkedArtifacts(item)) ||
      collectGeneratedArtifacts(item, workspaceRoot).length > 0,
  );
  linkedArtifactPresenceCache.set(items, { workspaceRoot, hasArtifacts });
  return hasArtifacts;
}

/**
 * Artifacts shared or generated in one stream window (tail or head). Unsent draft
 * attachments are deliberately not collected: only what reached the chat is an artifact.
 */
export function collectLinkedArtifacts(
  items: readonly StreamItem[] | undefined,
  workspaceRoot?: string,
): AgentArtifactSources {
  const accumulator = createAccumulator();
  for (const item of items ?? []) {
    for (const artifact of collectGeneratedArtifacts(item, workspaceRoot)) {
      if (accumulator.seen.has(artifact.id)) continue;
      accumulator.seen.add(artifact.id);
      accumulator.generated.push(artifact);
    }
    if (item.kind !== "user_message") continue;
    for (const image of item.images ?? []) {
      if (image.storageType !== "daemon-upload") {
        addScreenshot(accumulator, image);
        continue;
      }
      // An image kept on the host has no local bytes; list it as the upload it is.
      addUpload(accumulator, { ...image, type: "uploaded_file" });
    }
    for (const image of item.inlineImages ?? []) {
      addInlineScreenshot(accumulator, image);
    }
    for (const attachment of item.attachments ?? []) {
      if (attachment.type === "uploaded_file") {
        addUpload(accumulator, attachment);
      }
    }
  }
  return accumulatorToSources(accumulator);
}

function accumulatorToSources(accumulator: ArtifactAccumulator): AgentArtifactSources {
  return {
    ...(accumulator.generated.length ? { generated: accumulator.generated } : {}),
    screenshots: accumulator.screenshots,
    recordings: accumulator.recordings,
    files: accumulator.files,
  };
}
