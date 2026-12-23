// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, expect, test, vi } from "vitest";
import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { RequestTimings } from "./request-timings/index.js";

afterEach(() => vi.restoreAllMocks());

test("diagnostic finalization failure cannot reject an already delivered request", async () => {
  vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(900);
  vi.spyOn(RequestTimings.prototype, "finish").mockImplementation(() => {
    throw new Error("diagnostic finalization failed");
  });
  const response = { type: "fixture", payload: { stable: true } };
  const delivered: unknown[] = [];
  const warn = vi.fn();
  const handleMessage = vi.fn(async () => {
    delivered.push(response);
  });
  const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
    recordInboundSessionRequestType: ReturnType<typeof vi.fn>;
    recordRequestLatency: ReturnType<typeof vi.fn>;
    socketIdentities: Map<object, unknown>;
    mainThreadActivity: { begin(label: string): () => void };
    dispatchSessionMessage(ws: object, connection: unknown, message: unknown): Promise<void>;
  };
  server.recordInboundSessionRequestType = vi.fn();
  server.recordRequestLatency = vi.fn();
  server.socketIdentities = new Map();
  // The stall monitor is a class field; a bare prototype object has none.
  server.mainThreadActivity = { begin: () => () => {} };
  // Structural base: every session message first consults the connected-host link.
  (server as unknown as { hostLinks: Map<object, unknown> }).hostLinks = new Map();
  (server as unknown as { sessionInflightCounts: Map<object, number> }).sessionInflightCounts =
    new Map();
  (server as unknown as { daemonInflightRequests: number }).daemonInflightRequests = 0;
  (server as unknown as { activeInflightTrackers: Set<object> }).activeInflightTrackers = new Set();
  (server as unknown as { monotonicNow: () => number }).monotonicNow = () => performance.now();
  (server as unknown as { suspendGapDetector: { measureOverlap(): number } }).suspendGapDetector = {
    measureOverlap: () => 0,
  };
  await expect(
    server.dispatchSessionMessage(
      {},
      {
        clientId: "fixture",
        connectionLogger: { warn },
        session: { handleMessage, getRuntimeMetrics: () => ({ inflightRequests: 0 }) },
      },
      { type: "session", message: { type: "daemon.get_status.request", requestId: "fixed" } },
    ),
  ).resolves.toBeUndefined();
  expect(handleMessage).toHaveBeenCalledTimes(1);
  expect(delivered).toEqual([response]);
  expect(delivered[0]).toBe(response);
  expect(warn).toHaveBeenCalledWith(
    {
      requestType: "daemon.get_status.request",
      durationMs: 900,
      phasesMs: {},
      // The request being reported counts itself (24c522171).
      inflightRequests: 1,
      inflightAtStart: 1,
      daemonInflightRequests: 1,
      daemonInflightAtStart: 1,
    },
    "ws_slow_request",
  );
});

test.each([100, 500, 900])(
  "retains the slow threshold and response bytes at %sms",
  async (duration) => {
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const warn = vi.fn();
    const responses: string[] = [];
    const response = {
      type: "send_agent_message_response",
      payload: { requestId: "fixed", accepted: true, agentId: "fixture", error: null },
    };
    const handleMessage = vi.fn(
      async (_message: unknown, _source: unknown, timings?: RequestTimings) => {
        clock = 2;
        timings?.mark("auth");
        clock = 4;
        timings?.mark("lookup");
        clock = duration - 2;
        timings?.mark("provider");
        responses.push(JSON.stringify(response));
        clock = duration;
        timings?.mark("serialize");
      },
    );
    const server = Object.create(VoiceAssistantWebSocketServer.prototype) as {
      recordInboundSessionRequestType: ReturnType<typeof vi.fn>;
      recordRequestLatency: ReturnType<typeof vi.fn>;
      socketIdentities: Map<object, unknown>;
      mainThreadActivity: { begin(label: string): () => void };
      dispatchSessionMessage(ws: object, connection: unknown, message: unknown): Promise<void>;
    };
    server.recordInboundSessionRequestType = vi.fn();
    server.recordRequestLatency = vi.fn();
    server.socketIdentities = new Map();
    (server as unknown as { hostLinks: Map<object, unknown> }).hostLinks = new Map();
    (server as unknown as { sessionInflightCounts: Map<object, number> }).sessionInflightCounts =
      new Map();
    (server as unknown as { daemonInflightRequests: number }).daemonInflightRequests = 0;
    (server as unknown as { activeInflightTrackers: Set<object> }).activeInflightTrackers =
      new Set();
    (server as unknown as { monotonicNow: () => number }).monotonicNow = () => performance.now();
    (server as unknown as { suspendGapDetector: { measureOverlap(): number } }).suspendGapDetector =
      { measureOverlap: () => 0 };
    // The stall monitor is a class field; a bare prototype object has none.
    server.mainThreadActivity = { begin: () => () => {} };
    await server.dispatchSessionMessage(
      {},
      {
        clientId: "fixture",
        connectionLogger: { warn },
        session: { handleMessage, getRuntimeMetrics: () => ({ inflightRequests: 0 }) },
      },
      {
        type: "session",
        message: {
          type: "send_agent_message_request",
          requestId: "fixed",
          agentId: "fixture",
          text: "PRIVATE_PAYLOAD_NEVER_IN_TIMING_LOG",
        },
      },
    );
    expect(handleMessage).toHaveBeenCalledTimes(1);
    expect(responses).toEqual([JSON.stringify(response)]);
    expect(server.recordRequestLatency).toHaveBeenCalledWith(
      "send_agent_message_request",
      duration,
    );
    expect(warn).toHaveBeenCalledTimes(duration >= 500 ? 1 : 0);
    if (duration >= 500) {
      expect(warn).toHaveBeenCalledWith(
        {
          requestType: "send_agent_message_request",
          durationMs: duration,
          // The request being reported counts itself (24c522171).
          inflightRequests: 1,
          inflightAtStart: 1,
          daemonInflightRequests: 1,
          daemonInflightAtStart: 1,
          phasesMs: { auth: 2, lookup: 2, provider: duration - 6, serialize: 2, delivery: 0 },
        },
        "ws_slow_request",
      );
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain("PRIVATE_PAYLOAD_NEVER_IN_TIMING_LOG");
  },
);
