import { describe, expect, test, vi } from "vitest";
import { createCommittedTextAction } from "./committed-text";

const ready = { hostId: "host", sessionId: "session", ready: true, control: true, textInput: true };
describe("explicit committed text", () => {
  test("waits for final editing and admits a single bounded Unicode submission", () => {
    const action = createCommittedTextAction(),
      send = vi.fn();
    expect(action.begin(ready)).toBe(true);
    expect(action.begin(ready)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(action.finish("中한😀e\u0301👨‍👩‍👧\r\nx", ready, send)).toBe("queued");
    expect(send).toHaveBeenCalledExactlyOnceWith("中한😀e\u0301👨‍👩‍👧\nx");
    expect(action.finish("duplicate", ready, send)).toBe("unavailable");
  });
  test("never sends to a changed host/session or a suspended/revoked/view-only session", () => {
    for (const change of [
      { hostId: "other" },
      { sessionId: "other" },
      { sessionId: null },
      { ready: false },
      { control: false },
      { textInput: false },
    ]) {
      const action = createCommittedTextAction(),
        send = vi.fn();
      action.begin(ready);
      expect(action.finish("draft", { ...ready, ...change }, send)).toBe("unavailable");
      expect(send).not.toHaveBeenCalled();
    }
  });
  test("absent capability and invalid or canceled text produce no remote mutation", () => {
    expect(createCommittedTextAction().begin({ ...ready, textInput: false })).toBe(false);
    for (const text of ["", "\0", "\t", "\ud800", "x".repeat(257)]) {
      const action = createCommittedTextAction(),
        send = vi.fn();
      action.begin(ready);
      expect(action.finish(text, ready, send)).toBe("invalid");
      expect(send).not.toHaveBeenCalled();
    }
    const action = createCommittedTextAction(),
      send = vi.fn();
    action.begin(ready);
    action.cancel();
    expect(action.finish("draft", ready, send)).toBe("unavailable");
    expect(send).not.toHaveBeenCalled();
  });
  test("a send failure consumes this action and never retries the text", () => {
    const action = createCommittedTextAction(),
      send = vi.fn(() => {
        throw new Error("unknown");
      });
    action.begin(ready);
    expect(action.finish("draft", ready, send)).toBe("unavailable");
    expect(action.finish("draft", ready, send)).toBe("unavailable");
    expect(send).toHaveBeenCalledTimes(1);
  });
  test("a canceled editor completion cannot consume a newer Type action", () => {
    const action = createCommittedTextAction(),
      send = vi.fn();
    action.begin(ready, 1);
    action.cancel();
    action.begin(ready, 2);
    expect(action.finish("old preedit", ready, send, 1)).toBe("unavailable");
    expect(action.pending).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(action.finish("final", ready, send, 2)).toBe("queued");
    expect(send).toHaveBeenCalledExactlyOnceWith("final");
  });
});
