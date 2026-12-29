// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import type { AttachmentMetadata, ComposerAttachment } from "@/attachments/types";

export type ImageAttachment = AttachmentMetadata;

export interface MessagePayload {
  text: string;
  attachments: ComposerAttachment[];
  cwd: string;
  taskMode?: PromptTaskMode;
  forceSend?: boolean;
  /** Sent with the other send action, so it was chosen for this message. */
  chosen?: boolean;
}

/**
 * Text the draft owner hands the editor. `hydrated` is the owner's answer to a mount:
 * the draft's text as persisted or still pending from the editor that unmounted.
 */
export interface TextReplacement {
  kind: "initial" | "hydrated" | "replace";
  key: string;
  text: string;
}
