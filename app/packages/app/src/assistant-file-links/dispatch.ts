import {
  isAudioFilePath,
  isImageFilePath,
  isVideoFilePath,
} from "@/features/file-previews/local-video-preview";
import { normalizeWorkspaceFileLocation, type WorkspaceFileLocation } from "@/workspace/file-open";
import type { ChatMediaKind } from "@/features/file-previews/chat-media-viewer/store";
import { normalizeInlinePathTarget, type InlinePathTarget } from "./parse";

export type ChatFileDestination =
  | { kind: "directory"; directory: string }
  | { kind: "media"; media: ChatMediaKind; path: string }
  | { kind: "workspaceFile"; location: WorkspaceFileLocation };

/**
 * Decides what a chat file link should open once the resolver has produced a target.
 *
 * `normalizeInlinePathTarget` resolves a path under the agent cwd to a workspace-relative
 * path and leaves anything else absolute (or `~`). Both are file locations the owning
 * host resolves through the same file gateway: relative paths against the workspace root,
 * absolute paths against their filesystem or home root. Whether the read is permitted is
 * the host's decision, so the app attempts the link instead of refusing it up front.
 */
export function classifyChatFileDestination(input: {
  target: InlinePathTarget;
  cwd: string | undefined;
}): ChatFileDestination | null {
  const normalized = normalizeInlinePathTarget(input.target.path, input.cwd);
  if (!normalized) {
    return null;
  }

  if (!normalized.file) {
    return { kind: "directory", directory: normalized.directory };
  }

  const media = classifyChatMediaPath(normalized.file);
  if (media) {
    return { kind: "media", media, path: normalized.file };
  }

  const location = normalizeWorkspaceFileLocation({
    path: normalized.file,
    lineStart: input.target.lineStart,
    lineEnd: input.target.lineEnd,
  });
  if (!location) {
    return null;
  }

  return { kind: "workspaceFile", location };
}

export function classifyChatMediaPath(path: string): ChatMediaKind | null {
  if (isImageFilePath(path)) {
    return "image";
  }
  if (isVideoFilePath(path)) {
    return "video";
  }
  if (isAudioFilePath(path)) {
    return "audio";
  }
  return null;
}
