import type { UserComposerAttachment } from "@/attachments/types";
import type { ComposerTextSource } from "../text-source";

/** Capture the original owner before dispatch; UI callbacks remain current-scope only. */
export function captureAcceptedComposerDraft(input: {
  owner: ComposerTextSource;
  text: string;
  attachments: UserComposerAttachment[];
  isCurrent: () => boolean;
  readCurrentText: () => string;
  readCurrentAttachments: () => UserComposerAttachment[];
  clearDraft: (lifecycle: "sent" | "abandoned") => void;
  replaceText: (text: string) => void;
  setAttachments: (
    updater: (previous: UserComposerAttachment[]) => UserComposerAttachment[],
  ) => void;
}): () => void {
  const editVersion = input.owner.getEditVersion?.();
  return () => {
    if (input.owner.consumeSubmitted) {
      input.owner.consumeSubmitted({
        text: input.text,
        attachments: input.attachments,
        ...(editVersion === undefined ? {} : { editVersion }),
        ...(input.isCurrent() ? { currentText: input.readCurrentText() } : {}),
      });
      return;
    }
    // Non-persisted callers retain their controlled-draft contract.
    if (!input.isCurrent()) return;
    const currentText = input.readCurrentText();
    const remaining = [...input.attachments];
    const next = input.readCurrentAttachments().filter((attachment) => {
      const index = remaining.findIndex(
        (sent) => JSON.stringify(sent) === JSON.stringify(attachment),
      );
      if (index < 0) return true;
      remaining.splice(index, 1);
      return false;
    });
    if (currentText === input.text && !next.length) input.clearDraft("sent");
    if (currentText === input.text) input.replaceText("");
    input.setAttachments(() => next);
  };
}
