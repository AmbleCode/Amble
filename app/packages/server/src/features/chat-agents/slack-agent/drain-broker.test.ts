import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SLACK_INTERRUPTED_TEXT, createSlackAgentService } from "./service.js";
import { createSlackHostTransport } from "../../../integrations/slack/host-transport.js";
import type { SlackAgentConnectionConfig, SlackExecution, SlackInboundJob } from "./types.js";

/**
 * A broker that predates the `only: "stop"` poll option ignores it and leases whatever is queued.
 * During a drain the host must still honor the /stop and must not run the message it was handed.
 */
const endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
const config: SlackAgentConnectionConfig = {
  connectionId: "connection-1",
  connectionToken: "a".repeat(40),
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint,
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "CHAN", projectId: "project-1" }],
  enabled: true,
};
const job = (patch: Partial<SlackInboundJob>): SlackInboundJob => ({
  id: "job-1",
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  channelId: "CHAN",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "project",
  projectId: "project-1",
  text: "do the thing",
  operation: "message",
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  ...patch,
});

describe("a drain against a broker that ignores `only`", () => {
  let directory: string;
  let service: ReturnType<typeof createSlackAgentService>;
  const bodies: { path: string; body: Record<string, unknown> }[] = [];
  const queue: SlackInboundJob[][] = [];
  const execution: SlackExecution = {
    supportsChat: () => true,
    authorize: vi.fn(async () => true),
    create: vi.fn(async (_c, _j, key) => ({ agentId: key, workspaceId: "workspace-1" })),
    run: vi.fn(),
    cancel: vi.fn(async () => {}),
  };
  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "amble-slack-drain-"));
    bodies.length = 0;
    queue.length = 0;
    vi.mocked(execution.run).mockReset();
    vi.mocked(execution.cancel).mockClear();
    vi.mocked(execution.create).mockClear();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const requestPath = new URL(String(url)).pathname.split("/").pop()!;
      bodies.push({ path: requestPath, body: JSON.parse(String(init?.body ?? "{}")) });
      if (requestPath === "poll") return Response.json({ jobs: queue.shift() ?? [] });
      if (requestPath === "result") return Response.json({ delivery: "sent" });
      return Response.json({});
    }) as unknown as typeof fetch;
    service = createSlackAgentService({
      directory,
      endpoint,
      transport: createSlackHostTransport({ endpoint, fetch: fetchImpl }),
      execution,
    });
    await service.configure(config);
  });
  afterEach(async () => {
    await service.dispose();
    await rm(directory, { recursive: true, force: true });
  });

  it("cancels the running turn on the stop and refuses the leased message unrun", async () => {
    let finish!: (value: { status: "canceled"; text: string }) => void;
    const entered = new Promise<void>((resolve) => {
      vi.mocked(execution.run).mockImplementationOnce(
        async (_c, _j, _conv, _s, _a, onSubmitted) => {
          onSubmitted?.();
          resolve();
          return new Promise((done) => {
            finish = done;
          });
        },
      );
    });
    queue.push([job({ id: "job-1" })]);
    await service.pollOnce();
    await entered;
    service.beginDrain();
    vi.mocked(execution.cancel).mockImplementationOnce(async () => {
      finish({ status: "canceled", text: "Stopped" });
    });
    // The broker ignores `only` and hands back the stop together with a brand new message.
    queue.push([
      job({ id: "stop-1", operation: "stop", text: "job-1" }),
      job({ id: "late-2", messageTs: "124.000", threadTs: "124.000", text: "new work" }),
    ]);
    await service.pollOnce();
    await vi.waitFor(() => expect(execution.cancel).toHaveBeenCalled());
    await service.drain();

    let drainPoll: { path: string; body: Record<string, unknown> } | undefined;
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      if (bodies[i]!.path === "poll") {
        drainPoll = bodies[i];
        break;
      }
    }
    expect(drainPoll!.body).toMatchObject({ only: "stop" });
    expect(execution.run).toHaveBeenCalledTimes(1);
    const results = bodies.filter((entry) => entry.path === "result").map((entry) => entry.body);
    expect(results.find((entry) => entry.jobId === "late-2")).toMatchObject({
      status: "canceled",
      text: SLACK_INTERRUPTED_TEXT,
    });
    expect(results.some((entry) => entry.jobId === "stop-1" && entry.status === "canceled")).toBe(
      true,
    );
  });

  it("leases nothing new once the drain began, even from a broker that would hand it over", async () => {
    service.beginDrain();
    queue.push([job({ id: "late-3" })]);
    await service.pollOnce();
    const hasResult = () => bodies.some((entry) => entry.path === "result");
    await vi.waitFor(() => expect(hasResult()).toBe(true));
    expect(execution.run).not.toHaveBeenCalled();
    expect(execution.create).not.toHaveBeenCalled();
  });
});
