// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type {
  ComposerAttachment,
  PullRequestContextAttachment,
  UserComposerAttachment,
  WorkspaceComposerAttachment,
} from "@/attachments/types";
import type { AgentAttachment } from "@getpaseo/protocol/messages";
import { browserPageHost, formatBrowserPageAttachment } from "./browser-page";

export function isPullRequestContextAttachment(
  attachment: ComposerAttachment | undefined,
): attachment is PullRequestContextAttachment {
  return (
    attachment?.kind === "forge.change_request_comment" ||
    attachment?.kind === "forge.change_request_review" ||
    attachment?.kind === "forge.change_request_check" ||
    attachment?.kind === "github.pull_request_comment" ||
    attachment?.kind === "github.pull_request_review" ||
    attachment?.kind === "github.pull_request_check"
  );
}

export function isWorkspaceAttachment(
  attachment: ComposerAttachment | undefined,
): attachment is WorkspaceComposerAttachment {
  return (
    attachment?.kind === "review" ||
    attachment?.kind === "browser_element" ||
    attachment?.kind === "browser_page" ||
    attachment?.kind === "chat_history" ||
    isPullRequestContextAttachment(attachment)
  );
}

export function userAttachmentsOnly(
  attachments: readonly ComposerAttachment[],
): UserComposerAttachment[] {
  return attachments.filter(
    (attachment): attachment is UserComposerAttachment =>
      attachment.kind !== "review" &&
      attachment.kind !== "browser_element" &&
      attachment.kind !== "browser_page" &&
      attachment.kind !== "chat_history" &&
      !isPullRequestContextAttachment(attachment),
  );
}

export function workspaceAttachmentToSubmitAttachment(
  attachment: ComposerAttachment,
): AgentAttachment | null {
  if (attachment.kind === "browser_element") {
    return {
      type: "text",
      mimeType: "text/plain",
      title: `Browser element · ${attachment.attachment.tag}`,
      text: attachment.attachment.formatted,
    };
  }
  if (attachment.kind === "browser_page") {
    return {
      type: "text",
      mimeType: "text/plain",
      title: `Browser page \u00b7 ${browserPageHost(attachment.attachment.url)}`,
      text: formatBrowserPageAttachment(attachment.attachment),
    };
  }
  if (isPullRequestContextAttachment(attachment)) {
    return {
      type: "text",
      mimeType: "text/plain",
      title: attachment.title,
      text: attachment.text,
    };
  }
  if (attachment.kind === "chat_history") {
    // The host reads only its own agents, so the reference needs no server identity.
    return {
      ...attachment.attachment,
      chatHistorySource: {
        agentId: attachment.source.agentId,
        boundaryCursor: attachment.source.boundaryCursor ?? null,
      },
    };
  }
  return attachment.kind === "review" ? attachment.attachment : null;
}
