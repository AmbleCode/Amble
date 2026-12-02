// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { UserComposerAttachment } from "@/attachments/types";

/** Live text is read by editing consumers; containers subscribe only to what they display. */
export interface ComposerTextSource {
  getSnapshot: () => string;
  subscribe: (listener: () => void) => () => void;
  /** Scope-bound acceptance port; the optional live value includes not-yet-published edits. */
  getEditVersion?: () => number;
  consumeSubmitted?: (input: {
    text: string;
    attachments: UserComposerAttachment[];
    currentText?: string;
    editVersion?: number;
  }) => void;
}
