import { describe, expect, it } from "vitest";
import { AgentRequesters } from "./agent-requester.js";

describe("AgentRequesters", () => {
  it("knows the owner and a guest by their message, and nobody otherwise", () => {
    const requesters = new AgentRequesters();
    expect(requesters.of("a")).toBe("unknown");
    requesters.clientMessage("a", "m1", true);
    requesters.run("a", "m1");
    expect(requesters.of("a")).toBe("owner");
    // A retry of the same message keeps its sender.
    requesters.run("a", "m1");
    expect(requesters.of("a")).toBe("owner");
    // A schedule or wake-up has a message nobody sent from a client.
    requesters.run("a", "schedule-1");
    expect(requesters.of("a")).toBe("unknown");
    requesters.run("a", undefined);
    expect(requesters.of("a")).toBe("unknown");
  });

  it("never gives a turn holding someone else's words the owner's standing", () => {
    const requesters = new AgentRequesters();
    requesters.clientMessage("a", "guest", false);
    requesters.clientMessage("a", "mine", true);
    // The two may be joined into one turn under either id.
    requesters.run("a", "mine");
    expect(requesters.of("a")).toBe("other");
    requesters.clientMessage("a", "next", true);
    requesters.run("a", "next");
    expect(requesters.of("a")).toBe("owner");
  });

  it("lowers but never raises trust when a message steers a running turn", () => {
    const requesters = new AgentRequesters();
    requesters.clientMessage("a", "m1", true);
    requesters.run("a", "m1");
    requesters.steer("a", "from-an-agent");
    expect(requesters.of("a")).toBe("unknown");
    requesters.clientMessage("a", "m2", true);
    requesters.steer("a", "m2");
    expect(requesters.of("a")).toBe("unknown");
  });

  it("has a subagent follow its parent as it was when the subagent's turn started", () => {
    const requesters = new AgentRequesters();
    requesters.clientMessage("parent", "m1", true);
    requesters.run("parent", "m1");
    requesters.run("child", "task", "parent");
    expect(requesters.of("child")).toBe("owner");
    requesters.run("parent", "wake-up");
    expect(requesters.of("child")).toBe("owner");
    requesters.run("child", "task-2", "parent");
    expect(requesters.of("child")).toBe("unknown");
  });
});
