import { describe, expect, it } from "vitest";
import { hostCanKeep } from "./policy";

describe("hostCanKeep", () => {
  const queue = { agentMessageQueue: true };
  const details = { agentMessageQueue: true, queuedMessageDetails: true };

  it("needs a host queue", () => {
    expect(hostCanKeep(undefined, "agent")).toBe(false);
    expect(hostCanKeep({ queuedMessageDetails: true }, "agent")).toBe(false);
    expect(hostCanKeep(queue, "agent")).toBe(true);
  });

  it("queues task modes only on a host that keeps them", () => {
    expect(hostCanKeep(queue, "plan")).toBe(false);
    expect(hostCanKeep(details, "plan")).toBe(true);
    expect(hostCanKeep(details, "multitask")).toBe(true);
  });

  it("keeps Manager mode on the device", () => {
    expect(hostCanKeep(details, "manager")).toBe(false);
  });
});
