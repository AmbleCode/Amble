import { describe, expect, it, vi } from "vitest";
import { registerAgentMessageScroller, scrollAgentToMessage } from "./message-scroll";

describe("message scroll hook", () => {
  it("routes to the registered conversation and stops after unregister", () => {
    const scroll = vi.fn();
    const off = registerAgentMessageScroller("s", "a", scroll);
    expect(scrollAgentToMessage("s", "a", "m1")).toBe(true);
    expect(scroll).toHaveBeenCalledWith("m1");
    expect(scrollAgentToMessage("s", "other", "m1")).toBe(false);
    off();
    expect(scrollAgentToMessage("s", "a", "m1")).toBe(false);
  });

  it("does not let a stale cleanup remove a newer registration", () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = registerAgentMessageScroller("s", "a", first);
    const offSecond = registerAgentMessageScroller("s", "a", second);
    offFirst();
    expect(scrollAgentToMessage("s", "a", "m")).toBe(true);
    expect(second).toHaveBeenCalledWith("m");
    offSecond();
  });
});
