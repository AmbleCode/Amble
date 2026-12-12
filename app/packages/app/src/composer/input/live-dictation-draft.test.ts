// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { resolveComposerInputMode } from "@/composer/input-mode";
import {
  applyLivePartial,
  beginLiveDictation,
  cancelLiveDictation,
  countSpokenWords,
  failLiveDictation,
  mergeIntoDraft,
  settleLiveDictation,
} from "./live-dictation-draft";

/** Drives the pure functions the way the composer does, holding the draft in one variable. */
function createDraft(initial: string) {
  let draft = initial;
  let session = beginLiveDictation(draft);
  return {
    get draft() {
      return draft;
    },
    get session() {
      return session;
    },
    partial(text: string) {
      const step = applyLivePartial(session, draft, text);
      session = step.session;
      if (step.draft !== null) draft = step.draft;
    },
    type(next: string) {
      draft = next;
    },
    cancel() {
      const restored = cancelLiveDictation(session, draft);
      if (restored !== null) draft = restored;
    },
    fail() {
      session = failLiveDictation(session);
    },
    settle(finalText: string) {
      draft = mergeIntoDraft(settleLiveDictation(session, draft), finalText);
    },
  };
}

describe("live dictation draft", () => {
  it("replaces the previous partial instead of appending duplicates", () => {
    const d = createDraft("Please");
    d.partial("fix");
    d.partial("fix the login");
    d.partial("fix the login bug");
    expect(d.draft).toBe("Please fix the login bug");
  });

  it("starts from an empty draft without a leading space", () => {
    const d = createDraft("");
    d.partial("hello");
    expect(d.draft).toBe("hello");
  });

  it("does not pad when the draft already ends in whitespace", () => {
    const d = createDraft("Line one\n");
    d.partial("line two");
    expect(d.draft).toBe("Line one\nline two");
  });

  it("settles the final transcript over the live text", () => {
    const d = createDraft("Please");
    d.partial("fix the login bug");
    d.settle("Fix the login bug.");
    expect(d.draft).toBe("Please Fix the login bug.");
  });

  it("restores the draft exactly as it was when recording is cancelled", () => {
    const d = createDraft("Draft with trailing space ");
    d.partial("some words");
    expect(d.draft).toBe("Draft with trailing space some words");
    d.cancel();
    expect(d.draft).toBe("Draft with trailing space ");
  });

  it("leaves an untouched draft alone on cancel", () => {
    const d = createDraft("keep me");
    expect(cancelLiveDictation(d.session, d.draft)).toBeNull();
  });

  it("keeps whatever was recognised when recognition fails", () => {
    const d = createDraft("Note:");
    d.partial("buy milk");
    d.fail();
    expect(d.session.failed).toBe(true);
    expect(d.draft).toBe("Note: buy milk");
    // A retry that finishes replaces the live text rather than doubling it.
    d.settle("Buy milk.");
    expect(d.draft).toBe("Note: Buy milk.");
  });

  it("stops writing once the person edits the draft during recording", () => {
    const d = createDraft("");
    d.partial("hello wor");
    d.type("hello wor, edited");
    d.partial("hello world");
    expect(d.draft).toBe("hello wor, edited");
    expect(d.session.diverged).toBe(true);
    // Cancelling does not throw away their edit.
    d.cancel();
    expect(d.draft).toBe("hello wor, edited");
  });

  it("takes its own partial back out of an edited draft when the final arrives", () => {
    const d = createDraft("");
    d.partial("hello world");
    d.type("Intro. hello world");
    d.partial("hello world again");
    d.settle("Hello world, again.");
    expect(d.draft).toBe("Intro. Hello world, again.");
  });

  it("treats typing before the first partial as an edit", () => {
    const d = createDraft("a");
    d.type("ab");
    d.partial("spoken");
    expect(d.draft).toBe("ab");
  });

  it("ignores identical repeated partials", () => {
    const d = createDraft("x");
    const first = applyLivePartial(d.session, d.draft, "y");
    const again = applyLivePartial(first.session, first.draft ?? "", "y");
    expect(again.draft).toBeNull();
  });

  it("counts spoken words for the announcement", () => {
    expect(countSpokenWords("  one two  three ")).toBe(3);
    expect(countSpokenWords("   ")).toBe(0);
  });

  it("is unavailable to the terminal input mode, which has no voice", () => {
    expect(resolveComposerInputMode("terminal").showVoice).toBe(false);
    expect(resolveComposerInputMode("chat").showVoice).toBe(true);
  });
});
