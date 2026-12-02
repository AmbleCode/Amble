import { describe, expect, it, vi } from "vitest";
import { createReplySpeechController, type ReplySpeechPort } from "./controller";
import type { ReplySpeechFailure } from "./failure";
import { replyToSpeechText } from "./speech-text";

function fakePort() {
  const calls: {
    text: string;
    done(failure?: ReplySpeechFailure): void;
    cancel: ReturnType<typeof vi.fn>;
  }[] = [];
  const port: ReplySpeechPort = {
    speak(text, done) {
      const cancel = vi.fn(done);
      calls.push({ text, done, cancel });
      return cancel;
    },
  };
  return { port, calls };
}

describe("reply speech controller", () => {
  it("reports unsupported without a port and never speaks", () => {
    const c = createReplySpeechController(null);
    c.speak("a", "hi");
    expect(c.supported).toBe(false);
    expect(c.getSpeakingId()).toBeNull();
  });

  it("toggles one reply and replaces another", () => {
    const { port, calls } = fakePort();
    const c = createReplySpeechController(port);
    c.toggle("a", "first");
    expect(c.getSpeakingId()).toBe("a");
    c.toggle("b", "second");
    expect(calls[0].cancel).toHaveBeenCalled();
    expect(c.getSpeakingId()).toBe("b");
    c.toggle("b", "second");
    expect(c.getSpeakingId()).toBeNull();
  });

  it("clears on natural end and ignores a stale end", () => {
    const { port, calls } = fakePort();
    const c = createReplySpeechController(port);
    c.speak("a", "one");
    c.speak("b", "two");
    calls[0].done();
    expect(c.getSpeakingId()).toBe("b");
    calls[1].done();
    expect(c.getSpeakingId()).toBeNull();
  });

  it("stops on dispose and ignores later speech", () => {
    const { port, calls } = fakePort();
    const c = createReplySpeechController(port);
    c.speak("a", "one");
    c.dispose();
    expect(calls[0].cancel).toHaveBeenCalled();
    c.speak("b", "two");
    expect(calls).toHaveLength(1);
  });

  it("reports a failure of the current reply once, and never a stale or cancelled one", () => {
    const { port, calls } = fakePort();
    const onFailure = vi.fn();
    const c = createReplySpeechController(port, { onFailure });
    const failure: ReplySpeechFailure = { kind: "host", code: "KOKORO_NO_SPEAKABLE_TEXT" };
    c.speak("a", "one");
    c.speak("b", "two");
    calls[0].done(failure);
    expect(onFailure).not.toHaveBeenCalled();
    calls[1].done(failure);
    expect(onFailure).toHaveBeenCalledWith("b", failure);
    expect(c.getSpeakingId()).toBeNull();
    c.speak("c", "three");
    c.stop();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it("skips empty text", () => {
    const { port, calls } = fakePort();
    createReplySpeechController(port).speak("a", "  ");
    expect(calls).toHaveLength(0);
  });
});

describe("replyToSpeechText", () => {
  it("drops code, links and markers", () => {
    const text = replyToSpeechText(
      "## Done\n\nSee [the docs](http://x.y) and `npm test`.\n\n```ts\nconst a = 1;\n```\n- **bold** item",
    );
    expect(text).toBe("Done See the docs and npm test. bold item");
  });
});
