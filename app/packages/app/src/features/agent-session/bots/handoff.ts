import {
  buildDotContext,
  type Dot,
  type Page,
  type BotsProfileBinding,
  type BotsModelBinding,
} from "./model";

export interface DotChatDraft {
  draftId: string;
  text: string;
  instructions: string;
}

/** Narrow, provider-free seam: navigation prepares a draft, never dispatches a turn. */
export async function prepareDotChat(
  input: {
    dot: Dot;
    task: string;
    page?: Page | null;
    source?: string;
    allowEmptyTask?: boolean;
    /** An unnamed specialist may still keep an unsent composer draft; Send stays disabled. */
    allowUnnamedDot?: boolean;
  },
  operations: {
    createId(): string;
    saveSong?(): void | Promise<void>;
    preparePolicy?(draftId: string): void | Promise<void>;
    prepareProfile?(draftId: string, binding: BotsProfileBinding): void | Promise<void>;
    prepareModel?(draftId: string, binding: BotsModelBinding): void | Promise<void>;
    saveDraft(draft: DotChatDraft): void | Promise<void>;
    recordDraft(draftId: string): void | Promise<void>;
    openDraft(draftId: string): void;
  },
) {
  if (!input.allowEmptyTask && !input.task.trim()) throw new Error("DOTS_CHAT_INVALID");
  const instructions = buildDotContext(input.dot, input.page, input.source, {
    allowUnnamed: input.allowUnnamedDot,
  });
  const text = input.task.trim();
  const draftId = operations.createId();
  await operations.saveSong?.();
  await operations.preparePolicy?.(draftId);
  if (input.dot.modelBinding) {
    if (!operations.prepareModel) throw new Error("DOTS_MODEL_UNAVAILABLE");
    await operations.prepareModel(draftId, input.dot.modelBinding);
  } else if (input.dot.profileBinding) {
    if (!operations.prepareProfile) throw new Error("DOTS_PROFILE_UNAVAILABLE");
    await operations.prepareProfile(draftId, input.dot.profileBinding);
  }
  await operations.saveDraft({ draftId, text, instructions });
  await operations.recordDraft(draftId);
  operations.openDraft(draftId);
  return draftId;
}
