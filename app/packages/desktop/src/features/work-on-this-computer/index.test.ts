import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { CrossHostComputerOperation } from "@getpaseo/protocol/cross-host-computer";
import { workApprovalPrompt, WORK_APPROVAL_BUTTONS } from "./approval";
import { WorkOnThisComputerService, type WorkApprovalPresenterInput } from "./index";
import { OperationAbortedError } from "./runner";
import { WorkOnThisComputerStore } from "./store";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function setup(
  options: {
    response?: number | null | ((input: WorkApprovalPresenterInput) => Promise<number | null>);
    run?: (
      operation: CrossHostComputerOperation,
      options: { signal?: AbortSignal },
    ) => Promise<unknown>;
    approvalTimeoutMs?: number;
  } = {},
) {
  const root = await mkdtemp(path.join(tmpdir(), "amble-work-service-"));
  roots.push(root);
  const store = new WorkOnThisComputerStore(path.join(root, "work.json"));
  const prompts: WorkApprovalPresenterInput[] = [];
  const ran: CrossHostComputerOperation[] = [];
  const statuses: unknown[] = [];
  const showApproval = async (input: WorkApprovalPresenterInput) => {
    prompts.push(input);
    if (typeof options.response === "function") return await options.response(input);
    return options.response ?? 3;
  };
  const service = new WorkOnThisComputerService({
    store,
    showApproval,
    notify: (status) => statuses.push(status),
    ...(options.approvalTimeoutMs ? { approvalTimeoutMs: options.approvalTimeoutMs } : {}),
    runOperation: async (operation, runOptions) => {
      ran.push(operation);
      if (options.run) return await options.run(operation, runOptions);
      return { ok: true, kind: operation.kind };
    },
  });
  return { store, service, prompts, ran, statuses };
}

let opCounter = 0;
const op = (pathValue = "/tmp/a.txt"): CrossHostComputerOperation => ({
  kind: "read_file",
  path: pathValue,
});
const request = (serverId: string, operation: CrossHostComputerOperation, agentId = "agent-1") => ({
  serverId,
  computerId: "laptop-1",
  operationId: `op-${++opCounter}`,
  request: operation,
  agentId,
});

describe("work approval prompt", () => {
  it("names the exact action, defaults to Deny and includes long commands", () => {
    const long = `${"echo hello && ".repeat(200)}end`;
    const prompt = workApprovalPrompt({
      computerLabel: "Mac mini",
      agentId: "agent-1",
      operation: { kind: "run_command", command: long, cwd: "/tmp" },
      class: "command",
    });
    expect(prompt.buttons).toEqual([...WORK_APPROVAL_BUTTONS]);
    expect(prompt.defaultId).toBe(3);
    expect(prompt.cancelId).toBe(3);
    expect(prompt.message).toContain("Mac mini");
    expect(prompt.detail).toContain(long);
    expect(prompt.detail).toContain("Running commands can also read and change files");
  });
});

describe("work-on-this-computer service", () => {
  it("is off by default and refuses without asking or running", async () => {
    const { service, prompts, ran } = await setup();
    const result = await service.execute(request("host-a", op()));
    expect(result.status).toBe("denied");
    expect(prompts).toHaveLength(0);
    expect(ran).toHaveLength(0);
  });

  it("Allow once runs only the exact request and asks again for another; duplicates reuse the result", async () => {
    const { service, store, prompts, ran } = await setup({ response: 0 });
    store.setEnabled("host-a", "Mac mini", true);
    const input = request("host-a", op("/tmp/one.txt"));
    const first = await service.execute(input);
    expect(first).toEqual({ status: "ok", output: { ok: true, kind: "read_file" } });
    expect(prompts).toHaveLength(1);
    expect(prompts[0]?.prompt.detail).toContain("/tmp/one.txt");
    // Same operation id redelivered returns the first result without asking or running twice.
    expect(await service.execute(input)).toEqual(first);
    expect(prompts).toHaveLength(1);
    expect(ran).toHaveLength(1);
    // A different request asks again.
    await service.execute(request("host-a", op("/tmp/two.txt")));
    expect(prompts).toHaveLength(2);
    expect(ran).toHaveLength(2);
  });

  it("Allow for this chat covers only that agent, server and class, and ends on Stop or switch off", async () => {
    const { service, store, prompts } = await setup({ response: 1 });
    store.setEnabled("host-a", "Mac mini", true);
    await service.execute(request("host-a", op(), "agent-1"));
    await service.execute(request("host-a", op(), "agent-1"));
    expect(prompts).toHaveLength(1);
    // Another agent asks again.
    await service.execute(request("host-a", op(), "agent-2"));
    expect(prompts).toHaveLength(2);
    // Another class asks again.
    await service.execute(
      request("host-a", { kind: "write_file", path: "/tmp/w", content: "x" }, "agent-1"),
    );
    expect(prompts).toHaveLength(3);
    // Another computer asks again.
    store.setEnabled("host-b", "Other", true);
    await service.execute(request("host-b", op(), "agent-1"));
    expect(prompts).toHaveLength(4);
    service.stop("host-a");
    await service.execute(request("host-a", op(), "agent-1"));
    expect(prompts).toHaveLength(5);
  });

  it("Don't ask again saves the class for that computer across restarts and can be revoked", async () => {
    const { service, store, prompts } = await setup({ response: 2 });
    store.setEnabled("host-a", "Mac mini", true);
    await service.execute(request("host-a", op(), "agent-1"));
    expect(service.status("host-a").classes.read).toBe(true);
    await service.execute(request("host-a", op(), "agent-2"));
    expect(prompts).toHaveLength(1);
    await service.execute(request("host-a", { kind: "write_file", path: "/tmp/w", content: "x" }));
    expect(prompts).toHaveLength(2);
    expect(service.status("host-a").classes.change).toBe(true);
    // Revoking read asks again and stops a request running under it.
    service.setClass("host-a", "read", false);
    await service.execute(request("host-a", op(), "agent-1"));
    expect(prompts).toHaveLength(3);
    // Turning the switch off clears saved classes.
    service.setEnabled("host-a", "Mac mini", false);
    expect(service.status("host-a").classes).toEqual({
      read: false,
      change: false,
      command: false,
    });
  });

  it("Deny and a timeout deny without running", async () => {
    const denied = await setup({ response: 3 });
    denied.store.setEnabled("host-a", "Mac mini", true);
    expect((await denied.service.execute(request("host-a", op()))).status).toBe("denied");
    expect(denied.ran).toHaveLength(0);

    const timedOut = await setup({
      approvalTimeoutMs: 20,
      response: (input) =>
        new Promise((resolve) => {
          input.signal.addEventListener("abort", () => resolve(null), { once: true });
        }),
    });
    timedOut.store.setEnabled("host-a", "Mac mini", true);
    const result = await timedOut.service.execute(request("host-a", op()));
    expect(result.status).toBe("denied");
    expect(result.message).toContain("in time");
    expect(timedOut.ran).toHaveLength(0);
  });

  it("Stop during approval cancels before anything runs", async () => {
    const { service, store } = await setup({
      response: (input) =>
        new Promise((resolve) => {
          promptsSeen();
          input.signal.addEventListener("abort", () => resolve(null), { once: true });
          promptsSeen = () => {};
        }),
    });
    let promptsSeen = () => {};
    const waiting = new Promise<void>((resolve) => {
      promptsSeen = resolve;
    });
    store.setEnabled("host-a", "Mac mini", true);
    const running = service.execute(request("host-a", op()));
    await waiting;
    expect(service.status("host-a").active).toHaveLength(1);
    service.stop("host-a");
    const result = await running;
    expect(result.status).toBe("outcome_unknown");
    expect(result.message).toContain("did not start");
  });

  it("Stop while running kills it and reports outcome unknown; a dropped connection keeps chat grants", async () => {
    let started = () => {};
    let promptCount = 0;
    const run = (operation: CrossHostComputerOperation, options: { signal?: AbortSignal }) => {
      if (operation.kind === "list_files") return Promise.resolve({ entries: [] });
      return new Promise<unknown>((_resolve, reject) => {
        started();
        options.signal?.addEventListener("abort", () => reject(new OperationAbortedError()), {
          once: true,
        });
      });
    };
    const { service, store, prompts } = await setup({
      response: (input) => {
        promptCount += 1;
        void input;
        return Promise.resolve(1);
      },
      run,
    });
    store.setEnabled("host-a", "Mac mini", true);
    const first = new Promise<void>((resolve) => {
      started = resolve;
    });
    const running = service.execute(request("host-a", op()));
    await first;
    service.cancelHost("host-a");
    expect((await running).status).toBe("outcome_unknown");
    expect(service.status("host-a").active).toHaveLength(0);
    expect(promptCount).toBe(1);
    // A dropped connection keeps the Allow for this chat grant.
    const result = await service.execute(
      request("host-a", { kind: "list_files", path: "/tmp" }, "agent-1"),
    );
    expect(result.status).toBe("ok");
    expect(promptCount).toBe(1);
    expect(prompts).toHaveLength(1);
  });

  it("turns a thrown runner error into a failed result without leaking a crash", async () => {
    const { service, store } = await setup({
      response: 2,
      run: async () => {
        throw new Error("disk full");
      },
    });
    store.setEnabled("host-a", "Mac mini", true);
    store.setClass("host-a", "read", true);
    expect(await service.execute(request("host-a", op()))).toEqual({
      status: "failed",
      message: "disk full",
    });
  });

  it("revoking a class or forgetting an unpaired host aborts active work and clears grants", async () => {
    let started = () => {};
    const { service } = await setup({
      response: 2,
      run: (_operation, options) =>
        new Promise<unknown>((_resolve, reject) => {
          started();
          options.signal?.addEventListener("abort", () => reject(new OperationAbortedError()), {
            once: true,
          });
        }),
    });
    service.setEnabled("host-a", "Mac mini", true);
    service.setClass("host-a", "read", true);
    service.setClass("host-a", "change", true);
    const firstStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const activeRead = service.execute(request("host-a", op()));
    await firstStarted;
    service.setClass("host-a", "read", false);
    expect((await activeRead).status).toBe("outcome_unknown");
    expect(service.status("host-a").classes).toEqual({
      read: false,
      change: true,
      command: false,
    });
    service.forget("host-a");
    expect(service.status("host-a").enabled).toBe(false);
    expect(service.status("host-a").classes).toEqual({
      read: false,
      change: false,
      command: false,
    });
  });
});
