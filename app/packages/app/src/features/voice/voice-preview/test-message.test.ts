import { beforeEach, describe, expect, it } from "vitest";
import { VOICE_PREVIEW_SAMPLE } from "./preview-plan";
import {
  parseTestMessageDraft,
  resolveTestMessage,
  TEST_MESSAGE_MAX_LENGTH,
  useVoiceTestMessageStore,
} from "./test-message";

describe("test message", () => {
  beforeEach(() => useVoiceTestMessageStore.setState({ message: null }));

  it("uses the default when nothing is saved", () => {
    expect(resolveTestMessage(null)).toBe(VOICE_PREVIEW_SAMPLE);
    expect(resolveTestMessage(undefined)).toBe(VOICE_PREVIEW_SAMPLE);
    expect(useVoiceTestMessageStore.getState().message).toBeNull();
  });

  it("trims a draft", () => {
    expect(parseTestMessageDraft("  Hello there \n")).toEqual({ ok: true, value: "Hello there" });
    expect(resolveTestMessage("  Hello there ")).toBe("Hello there");
  });

  it("keeps inner newlines", () => {
    expect(parseTestMessageDraft("One.\nTwo.")).toEqual({ ok: true, value: "One.\nTwo." });
  });

  it("treats empty or whitespace-only as the default", () => {
    expect(parseTestMessageDraft("")).toEqual({ ok: true, value: null });
    expect(parseTestMessageDraft(" \n\t ")).toEqual({ ok: true, value: null });
    expect(resolveTestMessage("   ")).toBe(VOICE_PREVIEW_SAMPLE);
  });

  it("accepts exactly the cap and refuses one more", () => {
    const atCap = "a".repeat(TEST_MESSAGE_MAX_LENGTH);
    expect(parseTestMessageDraft(atCap)).toEqual({ ok: true, value: atCap });
    expect(parseTestMessageDraft(atCap + "a")).toEqual({ ok: false, error: "tooLong" });
  });

  it("falls back to the default for an oversized stored value", () => {
    expect(resolveTestMessage("a".repeat(TEST_MESSAGE_MAX_LENGTH + 1))).toBe(VOICE_PREVIEW_SAMPLE);
  });

  it("saves a trimmed message, ignores an oversized one and resets", () => {
    const store = useVoiceTestMessageStore.getState();
    store.setMessage("  Testing one two  ");
    expect(useVoiceTestMessageStore.getState().message).toBe("Testing one two");
    store.setMessage("a".repeat(TEST_MESSAGE_MAX_LENGTH + 1));
    expect(useVoiceTestMessageStore.getState().message).toBe("Testing one two");
    store.setMessage(null);
    expect(useVoiceTestMessageStore.getState().message).toBeNull();
    store.setMessage("   ");
    expect(useVoiceTestMessageStore.getState().message).toBeNull();
  });
});
