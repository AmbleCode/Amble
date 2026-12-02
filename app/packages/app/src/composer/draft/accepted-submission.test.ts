import { describe, expect, it, vi } from "vitest";
import type { ComposerTextSource } from "../text-source";
import { captureAcceptedComposerDraft } from "./accepted-submission";

function plainOwner(text: string): ComposerTextSource {
  return { getSnapshot: () => text, subscribe: () => () => {} } as ComposerTextSource;
}

function setup(overrides: { current?: boolean; liveText?: string } = {}) {
  const clearDraft = vi.fn();
  const replaceText = vi.fn();
  const setAttachments = vi.fn();
  const accept = captureAcceptedComposerDraft({
    owner: plainOwner("hello"),
    text: "hello",
    attachments: [],
    isCurrent: () => overrides.current ?? true,
    readCurrentText: () => overrides.liveText ?? "hello",
    readCurrentAttachments: () => [],
    clearDraft,
    replaceText,
    setAttachments,
  });
  return { accept, clearDraft, replaceText, setAttachments };
}

describe("captureAcceptedComposerDraft", () => {
  it("clears the draft and the text when the accepted text is still what was typed", () => {
    const { accept, clearDraft, replaceText } = setup();
    accept();
    expect(clearDraft).toHaveBeenCalledWith("sent");
    expect(replaceText).toHaveBeenCalledWith("");
  });

  it("keeps text typed while the send was in flight", () => {
    const { accept, clearDraft, replaceText } = setup({ liveText: "hello and more" });
    accept();
    expect(clearDraft).not.toHaveBeenCalled();
    expect(replaceText).not.toHaveBeenCalled();
  });

  it("does not touch another conversation's composer after navigation", () => {
    const { accept, clearDraft, replaceText, setAttachments } = setup({ current: false });
    accept();
    expect(clearDraft).not.toHaveBeenCalled();
    expect(replaceText).not.toHaveBeenCalled();
    expect(setAttachments).not.toHaveBeenCalled();
  });

  it("lets a persisted draft owner consume exactly the submitted snapshot", () => {
    const consumeSubmitted = vi.fn();
    const clearDraft = vi.fn();
    const accept = captureAcceptedComposerDraft({
      owner: { ...plainOwner("hello"), getEditVersion: () => 3, consumeSubmitted },
      text: "hello",
      attachments: [],
      isCurrent: () => false,
      readCurrentText: () => "elsewhere",
      readCurrentAttachments: () => [],
      clearDraft,
      replaceText: vi.fn(),
      setAttachments: vi.fn(),
    });
    accept();
    expect(consumeSubmitted).toHaveBeenCalledWith({
      text: "hello",
      attachments: [],
      editVersion: 3,
    });
    expect(clearDraft).not.toHaveBeenCalled();
  });
});
