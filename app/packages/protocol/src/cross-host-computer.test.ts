import { describe, expect, it } from "vitest";
import {
  CrossHostComputerOperationSchema,
  CrossHostComputerResultSchema,
  crossHostComputerClassFor,
} from "./cross-host-computer";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages";

describe("cross-host computer protocol", () => {
  it("classifies the three request classes", () => {
    expect(crossHostComputerClassFor({ kind: "read_file", path: "/a" })).toBe("read");
    expect(crossHostComputerClassFor({ kind: "list_files", path: "/a" })).toBe("read");
    expect(crossHostComputerClassFor({ kind: "search_files", path: "/a", query: "x" })).toBe(
      "read",
    );
    expect(crossHostComputerClassFor({ kind: "write_file", path: "/a", content: "x" })).toBe(
      "change",
    );
    expect(
      crossHostComputerClassFor({ kind: "edit_file", path: "/a", oldText: "a", newText: "b" }),
    ).toBe("change");
    expect(crossHostComputerClassFor({ kind: "run_command", command: "echo hi" })).toBe("command");
  });

  it("validates operations and results", () => {
    expect(
      CrossHostComputerOperationSchema.safeParse({ kind: "read_file", path: "/a" }).success,
    ).toBe(true);
    expect(
      CrossHostComputerOperationSchema.safeParse({ kind: "read_file", path: "" }).success,
    ).toBe(false);
    expect(
      CrossHostComputerOperationSchema.safeParse({
        kind: "run_command",
        command: "echo hi",
        timeoutMs: 0,
      }).success,
    ).toBe(false);
    expect(
      CrossHostComputerResultSchema.safeParse({ status: "ok", output: { content: "hi" } }).success,
    ).toBe(true);
    expect(
      CrossHostComputerResultSchema.safeParse({ status: "denied", message: "no" }).success,
    ).toBe(true);
    expect(CrossHostComputerResultSchema.safeParse({ status: "made-up" }).success).toBe(false);
  });

  it("validates the inbound and outbound messages", () => {
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "cross.host.computer.register.request",
        requestId: "req-1",
        computerId: "laptop-1",
        label: "Laptop",
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "cross.host.computer.reply",
        subscriptionId: "sub-1",
        operationId: "op-1",
        result: { status: "ok" },
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "cross.host.computer.register.response",
        payload: { requestId: "req-1", subscriptionId: "sub-1" },
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "cross.host.computer.execute",
        payload: {
          subscriptionId: "sub-1",
          operationId: "op-1",
          computerId: "laptop-1",
          request: { kind: "read_file", path: "/a" },
          class: "read",
        },
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "cross.host.computer.reply",
        subscriptionId: "sub-1",
        operationId: "op-1",
        result: { status: "nope" },
      }).success,
    ).toBe(false);
  });
});
