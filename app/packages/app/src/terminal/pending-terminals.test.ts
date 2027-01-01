import { describe, expect, it, vi } from "vitest";
import {
  cancelPendingTerminal,
  queuePendingTerminalInput,
  retryPendingTerminal,
  selectPendingTerminalIds,
  startPendingTerminal,
  takePendingTerminalInput,
  usePendingTerminalStore,
  type PendingTerminalCreateResult,
} from "./pending-terminals";

let nextId = 0;

function start(results: PendingTerminalCreateResult[] = [{ kind: "created" }]) {
  nextId += 1;
  const terminalId = `trm_test${nextId}`;
  const create = vi.fn(async () => results.shift() ?? { kind: "created" as const });
  const discard = vi.fn();
  startPendingTerminal(
    { terminalId, serverId: "server", workspaceId: "workspace" },
    { create, discard },
  );
  return { terminalId, create, discard };
}

const entry = (terminalId: string) => usePendingTerminalStore.getState().terminals[terminalId];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const typed = (data: string) => ({ type: "data" as const, data });

describe("pending terminals", () => {
  it("names the terminal at once, then hands over what was typed in order", async () => {
    const { terminalId } = start();
    expect(
      selectPendingTerminalIds(usePendingTerminalStore.getState().terminals, "server", "workspace"),
    ).toContain(terminalId);
    queuePendingTerminalInput(terminalId, typed("ls"));
    expect(takePendingTerminalInput(terminalId)).toEqual([]);
    await settle();
    queuePendingTerminalInput(terminalId, typed("\r"));

    expect(takePendingTerminalInput(terminalId)).toEqual([typed("ls"), typed("\r")]);
    expect(entry(terminalId)).toBeUndefined();
    expect(queuePendingTerminalInput(terminalId, typed("x"))).toBe(false);
  });

  it("keeps the typing through a failure and a retry", async () => {
    const { terminalId, create } = start([{ kind: "failed", reason: "no shell" }]);
    queuePendingTerminalInput(terminalId, typed("ls"));
    await settle();
    expect(entry(terminalId)).toMatchObject({ status: "failed", error: "no shell" });

    retryPendingTerminal(terminalId);
    await settle();

    expect(create).toHaveBeenCalledTimes(2);
    expect(takePendingTerminalInput(terminalId)).toEqual([typed("ls")]);
  });

  it("ends a terminal whose tab closed while it was opening", async () => {
    const { terminalId, discard } = start();
    expect(cancelPendingTerminal(terminalId)).toBe(true);
    await settle();
    expect(discard).toHaveBeenCalledTimes(1);
    expect(entry(terminalId)).toBeUndefined();
  });

  it("asks the host for nothing when a failed tab is closed", async () => {
    const { terminalId, discard } = start([{ kind: "failed", reason: "no shell" }]);
    await settle();
    expect(cancelPendingTerminal(terminalId)).toBe(true);
    expect(discard).not.toHaveBeenCalled();
  });

  it("leaves closing a confirmed terminal to the caller", async () => {
    const { terminalId } = start();
    await settle();
    expect(cancelPendingTerminal(terminalId)).toBe(false);
    expect(cancelPendingTerminal("trm_unknown")).toBe(false);
  });
});
