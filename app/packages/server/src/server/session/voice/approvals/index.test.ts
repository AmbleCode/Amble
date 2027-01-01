import pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AgentPermissionRequest } from "../../../agent/agent-sdk-types.js";
import { VOICE_ANSWER_WINDOW_MS, VOICE_ECHO_GUARD_MS, VoiceApprovals } from "./index.js";

const request = (id: string, command = "git push"): AgentPermissionRequest => ({
  id,
  provider: "claude",
  name: "Bash",
  kind: "tool",
  input: { command },
});

function setup({ allowByVoice = true, heard = true } = {}) {
  let pending: AgentPermissionRequest[] = [];
  let changed = () => {};
  let finishReading: (() => void) | undefined;
  const said: string[] = [];
  const respond = vi.fn(async () => {});
  const approvals = new VoiceApprovals({
    agentId: "agent",
    allowByVoice,
    logger: pino({ level: "silent" }),
    source: {
      pending: () => pending,
      subscribe: (_agentId, onChange) => {
        changed = onChange;
        return () => {};
      },
      respond,
    },
    say: (text) => {
      said.push(text);
      return new Promise((resolve) => {
        finishReading = () => resolve(heard);
      });
    },
  });
  approvals.start();
  const set = (...requests: AgentPermissionRequest[]) => {
    pending = requests;
    changed();
  };
  const read = async () => {
    finishReading?.();
    await vi.advanceTimersByTimeAsync(0);
  };
  /** An utterance begun once the echo guard has passed. */
  const speak = async (text: string) => {
    await vi.advanceTimersByTimeAsync(VOICE_ECHO_GUARD_MS);
    return approvals.handleTranscript(text, Date.now());
  };
  return { approvals, respond, said, set, read, speak };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("spoken approvals", () => {
  test("answers the request it read, once", async () => {
    const { respond, set, read, speak, said } = setup();
    set(request("r1"));
    await read();
    expect(await speak("Amble allow once")).toBe("consume");
    expect(respond).toHaveBeenCalledExactlyOnceWith("agent", "r1", { behavior: "allow" });
    expect(said.at(-1)).toBe("Allowed once.");
    await read();
    expect(await speak("Amble allow once")).toBe("consume");
    expect(respond).toHaveBeenCalledTimes(1);
    // With nothing waiting, ordinary words are the person's message again.
    expect(await speak("deny")).toBe("pass");
  });

  test("ignores what is heard while reading and as its echo", async () => {
    const { approvals, respond, set, read } = setup();
    set(request("r1"));
    const during = Date.now();
    expect(await approvals.handleTranscript("Amble allow once", during)).toBe("consume");
    await read();
    expect(await approvals.handleTranscript("Amble allow once", during)).toBe("consume");
    expect(await approvals.handleTranscript("Amble allow once", Date.now())).toBe("consume");
    expect(await approvals.handleTranscript("Amble allow once", null)).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
  });

  test("ignores speech that began while the call was speaking", async () => {
    const { approvals, respond, set, read, speak } = setup();
    set(request("r1"));
    await read();
    await vi.advanceTimersByTimeAsync(VOICE_ECHO_GUARD_MS);
    const end = approvals.beginSpeech();
    const during = Date.now();
    expect(await approvals.handleTranscript("Amble allow once", during)).toBe("consume");
    end();
    expect(await approvals.handleTranscript("Amble allow once", during)).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
    await speak("Amble allow once");
    expect(respond).toHaveBeenCalledTimes(1);
  });

  test("does nothing on unclear words", async () => {
    const { respond, set, read, speak } = setup();
    set(request("r1"));
    await read();
    expect(await speak("yeah go ahead")).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
  });

  test("expires the window", async () => {
    const { respond, set, read, speak } = setup();
    set(request("r1"));
    await read();
    await vi.advanceTimersByTimeAsync(VOICE_ANSWER_WINDOW_MS);
    expect(await speak("Amble allow once")).toBe("consume");
    await read();
    expect(await speak("deny")).toBe("pass");
    expect(respond).not.toHaveBeenCalled();
  });

  test("drops a request answered elsewhere", async () => {
    const { respond, set, read, speak } = setup();
    set(request("r1"));
    await read();
    set();
    expect(await speak("Amble allow once")).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
  });

  test("never carries an answer over to the request that replaced it", async () => {
    const { approvals, respond, set, read } = setup();
    set(request("r1"));
    await read();
    await vi.advanceTimersByTimeAsync(VOICE_ECHO_GUARD_MS);
    const startedForFirst = Date.now();
    await vi.advanceTimersByTimeAsync(10);
    set(request("r1", "git reset"));
    await read();
    expect(await approvals.handleTranscript("Amble allow once", startedForFirst)).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
  });

  test("answers nothing while two requests wait", async () => {
    const { respond, set, read, speak } = setup();
    set(request("r1"));
    await read();
    set(request("r1"), request("r2"));
    expect(await speak("Amble allow once")).toBe("consume");
    expect(respond).not.toHaveBeenCalled();
  });

  test.each([
    ["Allow by voice is off", { allowByVoice: false }],
    ["the request was not heard in full", { heard: false }],
  ])("only refuses when %s", async (_name, options) => {
    const { respond, set, read, speak } = setup(options);
    set(request("r1"));
    await read();
    await speak("Amble allow once");
    expect(respond).not.toHaveBeenCalled();
    await read();
    await speak("Amble deny");
    expect(respond).toHaveBeenCalledExactlyOnceWith("agent", "r1", { behavior: "deny" });
  });

  test("says when the computer refuses the answer", async () => {
    const { respond, set, read, speak, said } = setup();
    respond.mockRejectedValueOnce(new Error("AMBLE_UI_LOCKED"));
    set(request("r1"));
    await read();
    await speak("Amble allow once");
    expect(said.at(-1)).toContain("could not be answered by voice");
  });
});
