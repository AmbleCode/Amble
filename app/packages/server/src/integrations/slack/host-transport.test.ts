import { describe, expect, it, vi } from "vitest";
import { createSlackHostTransport } from "./host-transport.js";
import type {
  SlackAgentConnectionConfig,
  SlackInboundJob,
} from "../../features/chat-agents/slack-agent/index.js";
const endpoint = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack";
const connection: SlackAgentConnectionConfig = {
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
const job: SlackInboundJob = {
  id: "job-1",
  installationId: "install-1",
  teamId: "TEAM",
  userId: "USER",
  channelId: "CHAN",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "project",
  projectId: "project-1",
  text: "test",
  operation: "message",
  expiresAt: "2099-10-07T20:00:00+00:00",
};
function setup(response = Response.json({ jobs: [] })) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => response);
  return {
    fetch,
    transport: createSlackHostTransport({ endpoint, fetch }),
    signal: new AbortController().signal,
  };
}
describe("Slack bounded host broker transport", () => {
  it("uses only the configured endpoint and bearer token without redirects", async () => {
    const { fetch, transport, signal } = setup(Response.json({ jobs: [job] }));
    expect(await transport.poll(connection, signal)).toEqual([job]);
    expect(fetch).toHaveBeenCalledWith(
      `${endpoint}/host/poll`,
      expect.objectContaining({
        method: "POST",
        redirect: "error",
        headers: {
          authorization: `Bearer ${connection.connectionToken}`,
          "content-type": "application/json",
          "x-amble-host-features": "bot-name,dm-flat,teammates,edits",
        },
        body: JSON.stringify({ connectionId: connection.connectionId }),
      }),
    );
    await expect(
      transport.poll({ ...connection, endpoint: "https://elsewhere.example" }, signal),
    ).rejects.toThrow("SLACK_ENDPOINT_DENIED");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(() => createSlackHostTransport({ endpoint: "http://localhost:3000" })).toThrow();
  });
  it("sends a Bot name and reports features only for a relay that offers them", async () => {
    const { fetch, transport, signal } = setup(Response.json({ jobs: [] }));
    const result = {
      connectionId: connection.connectionId,
      jobId: "job-1",
      status: "completed" as const,
      text: "done",
      botName: "Writer",
    };
    const sent = () => JSON.parse(fetch.mock.calls.at(-1)![1]!.body as string);
    await transport.poll(connection, signal);
    expect(transport.supports!(connection, "bot-name")).toBe(false);
    fetch.mockResolvedValueOnce(Response.json({ delivery: "sent" }));
    await transport.result(connection, result, signal);
    expect(sent()).not.toHaveProperty("botName");
    const context = {
      ...job,
      teammates: [{ id: "U2", name: "Ana", away: true }],
      edits: [{ messageTs: "1.2", text: "new wording" }],
    };
    fetch.mockResolvedValueOnce(Response.json({ jobs: [context], features: ["bot-name"] }));
    expect(await transport.poll(connection, signal)).toEqual([context]);
    expect(transport.supports!(connection, "bot-name")).toBe(true);
    fetch.mockResolvedValueOnce(Response.json({ delivery: "sent" }));
    await transport.result(connection, result, signal);
    expect(sent().botName).toBe("Writer");
  });
  it("asks the broker for stop requests only during a drain", async () => {
    const { fetch, transport, signal } = setup(Response.json({ jobs: [] }));
    await transport.pollStops!(connection, signal);
    expect(fetch.mock.calls[0]![0]).toBe(`${endpoint}/host/poll`);
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      connectionId: connection.connectionId,
      only: "stop",
    });
  });
  it("syncs only approved routing and revokes only its connection", async () => {
    const { fetch, transport, signal } = setup();
    await transport.configure(connection, signal);
    fetch.mockResolvedValueOnce(Response.json({}));
    await transport.revoke(connection, signal);
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      connectionId: "connection-1",
      chatEnabled: true,
      channels: connection.channels,
    });
    expect(fetch.mock.calls[1]![0]).toBe(`${endpoint}/host/revoke`);
    expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toEqual({
      connectionId: "connection-1",
    });
  });
  it("projects result fields without any host-supplied Slack destination", async () => {
    const { fetch, transport, signal } = setup(Response.json({ delivery: "sent" }));
    await transport.result(
      connection,
      {
        connectionId: "connection-1",
        jobId: "job-1",
        status: "completed",
        text: "done",
        agentId: "agent-1",
        workspaceId: "workspace-1",
        channelId: "CINJECT",
      } as never,
      signal,
    );
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      connectionId: "connection-1",
      jobId: "job-1",
      status: "completed",
      text: "done",
      agentId: "agent-1",
      workspaceId: "workspace-1",
    });
    await expect(
      transport.result(
        connection,
        { connectionId: "other", jobId: "job-1", status: "completed", text: "done" },
        signal,
      ),
    ).rejects.toThrow("SLACK_RESULT_CONNECTION_DENIED");
  });
  it.each([401, 403])("distinguishes authoritative auth denial %s", async (status) => {
    const { transport, signal } = setup(new Response("private credential details", { status }));
    await expect(transport.poll(connection, signal)).rejects.toThrow("SLACK_BROKER_AUTH_DENIED");
  });
  it("sanitizes transient provider/network errors", async () => {
    const { fetch, transport, signal } = setup();
    fetch.mockRejectedValueOnce(new Error("secret=x /private/credentials"));
    await expect(transport.poll(connection, signal)).rejects.toThrow("SLACK_BROKER_UNAVAILABLE");
  });
  it("rejects redirected success responses and HTTP redirects", async () => {
    const response = Response.json({ jobs: [] });
    Object.defineProperty(response, "redirected", { value: true });
    const { transport, signal } = setup(response);
    await expect(transport.poll(connection, signal)).rejects.toThrow("SLACK_BROKER_UNAVAILABLE");
    const redirected = setup(
      new Response(null, { status: 302, headers: { location: "https://elsewhere.example" } }),
    );
    await expect(redirected.transport.poll(connection, signal)).rejects.toThrow(
      "SLACK_BROKER_UNAVAILABLE",
    );
  });
  it("bounds streaming response bytes and job batch length", async () => {
    const large = setup(new Response("x".repeat(1048577)));
    await expect(large.transport.poll(connection, large.signal)).rejects.toThrow(
      "SLACK_BROKER_RESPONSE_BOUNDS",
    );
    const batch = setup(Response.json({ jobs: Array.from({ length: 11 }, () => job) }));
    await expect(batch.transport.poll(connection, batch.signal)).rejects.toThrow();
  });
  it("accepts PostgreSQL offset timestamps and rejects malformed expiry", async () => {
    const valid = setup(Response.json({ jobs: [job] }));
    expect((await valid.transport.poll(connection, valid.signal))[0]!.expiresAt).toBe(
      job.expiresAt,
    );
    const invalid = setup(
      Response.json({ jobs: [{ ...job, expiresAt: "2026-99-07T20:00:00+00:00" }] }),
    );
    await expect(invalid.transport.poll(connection, invalid.signal)).rejects.toThrow();
  });
  it("propagates cancellation without sending an already revoked token", async () => {
    const { fetch, transport } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(transport.poll(connection, controller.signal)).rejects.toThrow(
      "SLACK_REQUEST_CANCELED",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("owns request deadlines", async () => {
    function rejectOnAbort(reject: (reason: Error) => void) {
      return () => reject(new Error("deadline"));
    }
    const fetch = vi.fn<typeof globalThis.fetch>(
      async (_url, options) =>
        new Promise((_resolve, reject) =>
          options!.signal!.addEventListener("abort", rejectOnAbort(reject)),
        ),
    );
    const transport = createSlackHostTransport({ endpoint, fetch, timeoutMs: 5 });
    await expect(transport.poll(connection, new AbortController().signal)).rejects.toThrow(
      "SLACK_BROKER_UNAVAILABLE",
    );
    expect(fetch.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  });
  it.each(["sent", "pending", "unknown", "denied"] as const)(
    "returns validated result delivery %s",
    async (delivery) => {
      const { transport, signal } = setup(Response.json({ delivery }));
      expect(
        await transport.result(
          connection,
          {
            connectionId: connection.connectionId,
            jobId: "job-1",
            status: "completed",
            text: "done",
          },
          signal,
        ),
      ).toEqual({ delivery });
    },
  );
  it("does not interpret a missing/unknown delivery field as successful Slack posting", async () => {
    const { transport, signal } = setup(Response.json({ ok: true }));
    await expect(
      transport.result(
        connection,
        {
          connectionId: connection.connectionId,
          jobId: "job-1",
          status: "completed",
          text: "done",
        },
        signal,
      ),
    ).rejects.toThrow();
  });
  it("normalizes a confirmed duplicate receipt to sent", async () => {
    const { transport, signal } = setup(Response.json({ delivery: "duplicate" }));
    expect(
      await transport.result(
        connection,
        {
          connectionId: connection.connectionId,
          jobId: "job-1",
          status: "completed",
          text: "done",
        },
        signal,
      ),
    ).toEqual({ delivery: "sent" });
  });
});
