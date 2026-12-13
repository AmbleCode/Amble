// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act, useCallback, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { EditingTextInput as ComposerTextInput } from "@/components/ui/text-input/text-input.web";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { mergeIntoDraft } from "./live-dictation-draft";
import { useLiveDictationDraft } from "./use-live-dictation-draft";

const messages = {
  started: "Dictating.",
  done: (count: number) => `Added ${count} words.`,
  failedKept: "Failed. Kept what was recognised.",
  failedNothing: "Failed.",
};

interface Controls {
  start: () => void;
  partial: (text: string) => void;
  final: (text: string) => void;
  cancel: () => void;
  fail: () => void;
  type: (text: string) => void;
}

let controls: Controls;

/**
 * The composer's real text input, driven through the same hook the composer uses, with the
 * dictation state machine replaced by buttons-in-code. Chat mode unless `enabled` is false.
 */
function Harness({ enabled }: { enabled: boolean }) {
  const inputRef = useRef<EditingTextInputHandle | null>(null);
  const valueRef = useRef("");
  const [isDictating, setIsDictating] = useState(false);
  const [status, setStatus] = useState("idle");
  const replaceText = useCallback((text: string) => {
    valueRef.current = text;
    inputRef.current?.replaceText(text);
  }, []);
  const live = useLiveDictationDraft({
    enabled,
    getDraft: () => valueRef.current,
    replaceText,
    isDictating,
    isProcessing: false,
    status,
    messages,
  });
  controls = {
    start: () => {
      setStatus("recording");
      setIsDictating(true);
    },
    partial: (text) => live.onPartialTranscript(text),
    final: (text) => {
      const value = live.settle(text);
      setIsDictating(false);
      setStatus("idle");
      replaceText(mergeIntoDraft(value, text));
    },
    cancel: () => {
      live.cancel();
      setIsDictating(false);
      setStatus("idle");
    },
    fail: () => {
      setIsDictating(false);
      setStatus("failed");
    },
    type: replaceText,
  };
  return (
    <div>
      <ComposerTextInput
        ref={inputRef}
        initialValue=""
        multiline={true}
        onChangeText={(text) => {
          valueRef.current = text;
        }}
        testID="composer-input"
      />
      <div role="status" aria-live="polite" data-testid="live-status">
        {live.announcement}
      </div>
      <span data-testid="live-flag">{String(live.isLive)}</span>
    </div>
  );
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(enabled = true) {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root!.render(<Harness enabled={enabled} />));
  return {
    textarea: container.querySelector("textarea")!,
    status: () => container!.querySelector('[data-testid="live-status"]')!.textContent,
    live: () => container!.querySelector('[data-testid="live-flag"]')!.textContent,
  };
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("live dictation in the composer input", () => {
  it("shows the sentence forming in the textarea, then settles it editable", () => {
    const view = mount();
    act(() => controls.type("Please"));
    act(() => controls.start());
    expect(view.live()).toBe("true");

    act(() => controls.partial("fix"));
    expect(view.textarea.value).toBe("Please fix");
    act(() => controls.partial("fix the login"));
    expect(view.textarea.value).toBe("Please fix the login");
    act(() => controls.partial("fix the login bug"));
    expect(view.textarea.value).toBe("Please fix the login bug");

    act(() => controls.final("Fix the login bug."));
    expect(view.textarea.value).toBe("Please Fix the login bug.");
    expect(view.live()).toBe("false");
    expect(view.textarea.readOnly).toBe(false);
  });

  it("announces start and finish, never the individual partial words", () => {
    const view = mount();
    act(() => controls.start());
    const announced = [view.status()];
    act(() => controls.partial("one"));
    announced.push(view.status());
    act(() => controls.partial("one two"));
    announced.push(view.status());
    expect(new Set(announced)).toEqual(new Set(["Dictating."]));
    act(() => controls.final("one two"));
    expect(view.status()).toBe("Added 2 words.");
  });

  it("restores the draft exactly when cancelled", () => {
    const view = mount();
    act(() => controls.type("Keep this "));
    act(() => controls.start());
    act(() => controls.partial("spoken words"));
    expect(view.textarea.value).toBe("Keep this spoken words");
    act(() => controls.cancel());
    expect(view.textarea.value).toBe("Keep this ");
  });

  it("keeps recognised words and says so when recognition fails", () => {
    const view = mount();
    act(() => controls.start());
    act(() => controls.partial("buy milk"));
    act(() => controls.fail());
    expect(view.textarea.value).toBe("buy milk");
    expect(view.status()).toBe("Failed. Kept what was recognised.");
  });

  it("does nothing in the terminal input mode", () => {
    const view = mount(false);
    act(() => controls.type("ls"));
    act(() => controls.start());
    act(() => controls.partial("rm -rf"));
    expect(view.textarea.value).toBe("ls");
    expect(view.live()).toBe("false");
    expect(view.status()).toBe("");
  });
});
