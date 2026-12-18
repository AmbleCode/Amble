import { describe, expect, it } from "vitest";
import { createAgentStartGate, WAITER_STALE_MS, type AgentLimitAgent } from "./gate.js";

function setup(limit: number) {
  const agents = new Map<string, AgentLimitAgent>();
  let clock = 1_000;
  let current = limit;
  const gate = createAgentStartGate({
    limit: () => current,
    agents: () => [...agents.values()],
    now: () => clock,
  });
  const put = (id: string, patch: Partial<AgentLimitAgent> = {}) =>
    agents.set(id, {
      id,
      parentId: null,
      running: false,
      waitingOnPerson: false,
      ...agents.get(id),
      ...patch,
    });
  return {
    gate,
    put,
    run: (id: string, parentId: string | null = null) => put(id, { running: true, parentId }),
    stop: (id: string) => put(id, { running: false }),
    setLimit: (next: number) => {
      current = next;
    },
    pass: (ms: number) => {
      clock += ms;
    },
  };
}

describe("agent start gate", () => {
  it("is off at 0", () => {
    const { gate, run } = setup(0);
    for (const id of ["a", "b", "c"]) run(id);
    expect(gate.tryStart("d")).not.toBeNull();
    expect(gate.isWaiting("d")).toBe(false);
  });

  it("holds a new turn at the limit and lets it go when a turn ends", () => {
    const { gate, run, stop } = setup(2);
    run("a");
    run("b");
    expect(gate.tryStart("c")).toBeNull();
    expect(gate.isWaiting("c")).toBe(true);
    stop("a");
    expect(gate.tryStart("c")).not.toBeNull();
    expect(gate.isWaiting("c")).toBe(false);
  });

  it("never holds a chat that is already running", () => {
    const { gate, run } = setup(1);
    run("a");
    expect(gate.tryStart("a")).not.toBeNull();
  });

  it("counts a start that has been allowed but has not reached its turn", () => {
    const { gate } = setup(1);
    const slot = gate.tryStart("a");
    expect(slot).not.toBeNull();
    expect(gate.tryStart("b")).toBeNull();
    slot?.release();
    expect(gate.tryStart("b")).not.toBeNull();
  });

  it("serves waiting chats in arrival order", () => {
    const { gate, run, stop } = setup(1);
    run("a");
    expect(gate.tryStart("first")).toBeNull();
    expect(gate.tryStart("second")).toBeNull();
    stop("a");
    expect(gate.tryStart("second")).toBeNull();
    expect(gate.tryStart("first")).not.toBeNull();
  });

  it("drops the place of a chat that stopped asking", () => {
    const { gate, run, stop, pass } = setup(1);
    run("a");
    expect(gate.tryStart("gone")).toBeNull();
    stop("a");
    pass(WAITER_STALE_MS + 1);
    expect(gate.tryStart("next")).not.toBeNull();
  });

  it("drops the place of a forgotten chat", () => {
    const { gate, run, stop } = setup(1);
    run("a");
    expect(gate.tryStart("gone")).toBeNull();
    gate.forget("gone");
    stop("a");
    expect(gate.tryStart("next")).not.toBeNull();
  });

  it("applies a raised limit and lets everything go when turned off", () => {
    const { gate, run, setLimit } = setup(1);
    run("a");
    expect(gate.tryStart("b")).toBeNull();
    setLimit(2);
    expect(gate.tryStart("b")).not.toBeNull();
    setLimit(0);
    expect(gate.isWaiting("b")).toBe(false);
  });

  it("does not count a turn that waits for the person", () => {
    const { gate, run, put } = setup(1);
    run("a");
    put("a", { waitingOnPerson: true });
    expect(gate.tryStart("b")).not.toBeNull();
  });

  describe("subagents", () => {
    it("starts the child of a running parent at a limit of 1", () => {
      const { gate, run, put } = setup(1);
      run("parent");
      put("child", { parentId: "parent" });
      expect(gate.tryStart("child")).not.toBeNull();
    });

    it("holds a second child while the first is running, then lets it go", () => {
      const { gate, run, put, stop } = setup(1);
      run("parent");
      run("one", "parent");
      put("two", { parentId: "parent" });
      expect(gate.tryStart("two")).toBeNull();
      stop("one");
      expect(gate.tryStart("two")).not.toBeNull();
    });

    it("gives every parent its own child when parents hold all the slots", () => {
      const { gate, run, put } = setup(2);
      run("p1");
      run("p2");
      put("c1", { parentId: "p1" });
      put("c2", { parentId: "p2" });
      expect(gate.tryStart("c1")).not.toBeNull();
      expect(gate.tryStart("c2")).not.toBeNull();
    });

    it("starts a grandchild while its parent and grandparent wait on it", () => {
      const { gate, run, put } = setup(1);
      run("root");
      run("child", "root");
      put("grandchild", { parentId: "child" });
      expect(gate.tryStart("grandchild")).not.toBeNull();
    });

    it("does not count a parent that is waiting on a running child", () => {
      const { gate, run } = setup(2);
      run("parent");
      run("child", "parent");
      expect(gate.tryStart("unrelated")).not.toBeNull();
    });

    it("lets a child that was asked for before pass chats waiting ahead of it", () => {
      const { gate, run, put } = setup(1);
      run("parent");
      expect(gate.tryStart("unrelated")).toBeNull();
      put("child", { parentId: "parent" });
      expect(gate.tryStart("child")).not.toBeNull();
    });

    it("treats the running sender of a message like a parent", () => {
      const { gate, run } = setup(1);
      run("sender");
      expect(gate.tryStart("peer", ["sender"])).not.toBeNull();
    });

    it("gives no exception for a parent that is idle", () => {
      const { gate, run, put } = setup(1);
      run("other");
      put("parent");
      put("child", { parentId: "parent" });
      expect(gate.tryStart("child", ["parent"])).toBeNull();
    });

    it("terminates on a parent cycle", () => {
      const { gate, run, put } = setup(1);
      run("other");
      put("x", { parentId: "y" });
      put("y", { parentId: "x" });
      expect(gate.tryStart("x")).toBeNull();
    });
  });
});
