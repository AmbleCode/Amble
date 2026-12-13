// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { decideWakeArming, type WakeLifecycleSnapshot } from "./wake-lifecycle.js";
import { WakeListener, type WakeTranscriptSession } from "./wake-listener.js";
import {
  compileWakePhrases,
  isUsableWakePhrase,
  matchWakePhrase,
  normalizeWakePhrase,
  wakePhraseIssue,
} from "./wake-phrases.js";
import { readWakeSettings, saveWakePhrase, setWakeListeningEnabled } from "./wake-store.js";

const ada = { botId: "bot-ada", botName: "Ada", phrase: "hey ada" };

describe("wake phrases", () => {
  test("normalise case and inner whitespace", () => {
    expect(normalizeWakePhrase("  Hey   ADA ")).toBe("hey ada");
  });

  test("a phrase needs two words, or two characters where words are not spaced", () => {
    expect(isUsableWakePhrase("hey ada")).toBe(true);
    expect(isUsableWakePhrase("hey")).toBe(false);
    expect(isUsableWakePhrase("你好")).toBe(true);
    expect(isUsableWakePhrase("")).toBe(false);
  });

  test("a duplicate or unusable phrase is refused with the reason", () => {
    expect(wakePhraseIssue("", [ada])).toBe("empty");
    expect(wakePhraseIssue("hey", [ada])).toBe("too_short");
    expect(wakePhraseIssue("Hey Ada", [ada])).toBe("duplicate");
    expect(wakePhraseIssue("hey max", [ada])).toBe(null);
  });

  test("whole words in order match, never a word that merely starts the same", () => {
    expect(matchWakePhrase("ok hey ada what's up", [ada])?.botName).toBe("Ada");
    expect(matchWakePhrase("hey adamant question", [ada])).toBe(null);
    expect(matchWakePhrase("ada hey", [ada])).toBe(null);
  });

  test("the most specific phrase wins", () => {
    const work = { botId: "bot-work", botName: "Work", phrase: "hey ada work" };
    expect(matchWakePhrase("hey ada work, are you there", [ada, work])?.botName).toBe("Work");
    expect(matchWakePhrase("hey ada, are you there", [ada, work])?.botName).toBe("Ada");
  });

  test("a phrase for a script without word spacing matches as a contiguous run", () => {
    const chinese = { botId: "bot-zh", botName: "小爱", phrase: "你好小爱" };
    expect(matchWakePhrase("你好小爱在吗", [chinese])?.botName).toBe("小爱");
    expect(matchWakePhrase("你好", [chinese])).toBe(null);
  });

  test("compiling drops phrases that could fire on ordinary speech", () => {
    expect(compileWakePhrases([ada, { ...ada, phrase: "hey" }])).toHaveLength(1);
  });
});

describe("when the phone may listen", () => {
  const ready: WakeLifecycleSnapshot = {
    isForeground: true,
    isHostConnected: true,
    isEnabled: true,
    microphonePermitted: true,
    isVoiceIdle: true,
    bindings: [ada],
  };

  test("all conditions true arms it", () => {
    expect(decideWakeArming(ready)).toEqual({ arm: true });
  });

  test("each missing condition names itself", () => {
    expect(decideWakeArming({ ...ready, isEnabled: false })).toEqual({
      arm: false,
      reason: "off",
    });
    expect(decideWakeArming({ ...ready, isForeground: false })).toEqual({
      arm: false,
      reason: "background",
    });
    expect(decideWakeArming({ ...ready, isHostConnected: false })).toEqual({
      arm: false,
      reason: "disconnected",
    });
    expect(decideWakeArming({ ...ready, bindings: [] })).toEqual({
      arm: false,
      reason: "no_phrases",
    });
    expect(decideWakeArming({ ...ready, microphonePermitted: false })).toEqual({
      arm: false,
      reason: "mic",
    });
    expect(decideWakeArming({ ...ready, isVoiceIdle: false })).toEqual({
      arm: false,
      reason: "busy",
    });
  });
});

describe("the listener", () => {
  function createListener() {
    const chunks: string[] = [];
    const woke: string[] = [];
    let started = 0;
    let stopped = 0;
    let session: (WakeTranscriptSession & { pushed: string[]; closed: boolean }) | null = null;
    let emitText: ((text: string) => void) | null = null;
    const listener = new WakeListener({
      microphone: {
        start: async (onChunk) => {
          started += 1;
          onChunk("AAAA");
          chunks.push("AAAA");
        },
        stop: async () => {
          stopped += 1;
        },
      },
      openTranscript: (onText) => {
        emitText = onText;
        session = {
          pushed: [],
          closed: false,
          push(chunk) {
            this.pushed.push(chunk);
          },
          close() {
            this.closed = true;
          },
        };
        return session;
      },
      onWake: (binding) => woke.push(binding.botName),
    });
    return {
      listener,
      woke,
      chunks,
      counts: () => ({ started, stopped }),
      session: () => session,
      hear: (text: string) => emitText?.(text),
    };
  }

  test("arming holds the microphone and feeds the stream, and a match starts a call", async () => {
    const harness = createListener();
    await harness.listener.arm([ada]);
    expect(harness.listener.isListening).toBe(true);
    expect(harness.counts().started).toBe(1);
    expect(harness.session()?.pushed).toEqual(["AAAA"]);

    harness.hear("so I said hey ada");
    expect(harness.woke).toEqual(["Ada"]);
    // The listener lets go of the microphone before the call starts.
    expect(harness.listener.isListening).toBe(false);
    expect(harness.counts().stopped).toBe(1);
    expect(harness.session()?.closed).toBe(true);
  });

  test("one arm gives one call", async () => {
    const harness = createListener();
    await harness.listener.arm([ada]);
    harness.hear("hey ada");
    harness.hear("hey ada again");
    expect(harness.woke).toEqual(["Ada"]);
  });

  test("a transcript without the phrase leaves it listening", async () => {
    const harness = createListener();
    await harness.listener.arm([ada]);
    harness.hear("what's the weather");
    expect(harness.listener.isListening).toBe(true);
    expect(harness.listener.lastHeard).toBe("what's the weather");
    expect(harness.woke).toEqual([]);
  });

  test("disarming stops the microphone and ignores anything that arrives afterwards", async () => {
    const harness = createListener();
    await harness.listener.arm([ada]);
    await harness.listener.disarm();
    expect(harness.counts().stopped).toBe(1);
    harness.hear("hey ada");
    expect(harness.woke).toEqual([]);
  });

  test("arming with nothing usable does not hold the microphone", async () => {
    const harness = createListener();
    await harness.listener.arm([{ ...ada, phrase: "hey" }]);
    expect(harness.listener.isListening).toBe(false);
    expect(harness.counts().started).toBe(0);
  });
});

describe("wake settings", () => {
  function memoryStorage() {
    const values = new Map<string, string>();
    return {
      getItem: async (key: string) => values.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        values.set(key, value);
      },
      values,
    };
  }

  test("listening is off until the user turns it on", async () => {
    const storage = memoryStorage();
    expect(await readWakeSettings(storage)).toEqual({ enabled: false, bindings: [] });
    await setWakeListeningEnabled(true, storage);
    expect((await readWakeSettings(storage)).enabled).toBe(true);
  });

  test("a saved phrase is normalised and replaces that Bot's previous one", async () => {
    const storage = memoryStorage();
    await saveWakePhrase(ada, storage);
    await saveWakePhrase({ ...ada, phrase: "Okay  Ada" }, storage);
    const settings = await readWakeSettings(storage);
    expect(settings.bindings).toEqual([{ ...ada, phrase: "okay ada" }]);
  });

  test("an unusable phrase is refused and nothing is written", async () => {
    const storage = memoryStorage();
    const result = await saveWakePhrase({ ...ada, phrase: "hey" }, storage);
    expect(result.issue).toBe("too_short");
    expect((await readWakeSettings(storage)).bindings).toEqual([]);
  });

  test("a stored phrase that is no longer usable is dropped on read", async () => {
    const storage = memoryStorage();
    await storage.setItem(
      "@amble:voice-wake",
      JSON.stringify({ enabled: true, bindings: [{ ...ada, phrase: "hey" }] }),
    );
    expect((await readWakeSettings(storage)).bindings).toEqual([]);
  });
});
