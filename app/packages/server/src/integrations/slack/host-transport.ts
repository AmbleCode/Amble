import { z } from "zod";
import {
  SlackAgentEndpointSchema,
  type SlackAgentConnectionConfig,
} from "@getpaseo/protocol/slack-agent";
import {
  SLACK_HOST_FEATURES,
  SlackHostError,
  SlackInboundJobSchema,
  type SlackHostResult,
  type SlackHostTransport,
} from "../../features/chat-agents/slack-agent/index.js";
export interface SlackHostTransportOptions {
  endpoint: string;
  /** Network injection for tests; production uses the fixed public endpoint. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}
const PollAnswer = z
  .object({
    jobs: z.array(SlackInboundJobSchema).max(10),
    features: z.array(z.string().max(40)).max(20).optional(),
  })
  .strict();
export function createSlackHostTransport(options: SlackHostTransportOptions): SlackHostTransport {
  const endpoint = SlackAgentEndpointSchema.parse(options.endpoint);
  const request = options.fetch ?? fetch;
  async function post(
    connection: SlackAgentConnectionConfig,
    route: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (connection.endpoint !== endpoint) throw new SlackHostError("SLACK_ENDPOINT_DENIED");
    if (signal.aborted) throw new SlackHostError("SLACK_REQUEST_CANCELED");
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, options.timeoutMs ?? 15000);
    try {
      const response = await request(`${endpoint}/host/${route}`, {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${connection.connectionToken}`,
          "content-type": "application/json",
          "x-amble-host-features": SLACK_HOST_FEATURES.join(","),
        },
        body: JSON.stringify(body),
      });
      if (response.status === 401 || response.status === 403)
        throw new SlackHostError("SLACK_BROKER_AUTH_DENIED");
      if (!response.ok || response.redirected) throw new SlackHostError("SLACK_BROKER_UNAVAILABLE");
      const reader = response.body?.getReader();
      if (!reader) return {};
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 1048576) throw new SlackHostError("SLACK_BROKER_RESPONSE_BOUNDS");
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      if (!size) return {};
      return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    } catch (error) {
      if (error instanceof SlackHostError) throw error;
      throw new SlackHostError(
        signal.aborted ? "SLACK_REQUEST_CANCELED" : "SLACK_BROKER_UNAVAILABLE",
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }
  const offered = new Map<string, readonly string[]>();
  async function poll(
    connection: SlackAgentConnectionConfig,
    body: Record<string, string>,
    signal: AbortSignal,
  ) {
    const answer = PollAnswer.parse(await post(connection, "poll", body, signal));
    offered.set(connection.connectionId, answer.features ?? []);
    return answer.jobs;
  }
  return {
    supports: (connection, feature) =>
      offered.get(connection.connectionId)?.includes(feature) === true,
    async configure(connection, signal) {
      await post(
        connection,
        "configure",
        {
          connectionId: connection.connectionId,
          chatEnabled: connection.chatEnabled,
          channels: connection.channels,
        },
        signal,
      );
    },
    async revoke(connection, signal) {
      await post(connection, "revoke", { connectionId: connection.connectionId }, signal);
    },
    async poll(connection, signal) {
      return poll(connection, { connectionId: connection.connectionId }, signal);
    },
    async pollStops(connection, signal) {
      return poll(connection, { connectionId: connection.connectionId, only: "stop" }, signal);
    },
    async result(connection, result: SlackHostResult, signal) {
      if (result.connectionId !== connection.connectionId)
        throw new SlackHostError("SLACK_RESULT_CONNECTION_DENIED");
      const outcome = z
        .object({ delivery: z.enum(["sent", "pending", "unknown", "denied", "duplicate"]) })
        .parse(
          await post(
            connection,
            "result",
            {
              connectionId: connection.connectionId,
              jobId: result.jobId,
              status: result.status,
              text: result.text,
              ...(result.botName && offered.get(connection.connectionId)?.includes("bot-name")
                ? { botName: result.botName }
                : {}),
              ...(result.agentId ? { agentId: result.agentId } : {}),
              ...(result.workspaceId ? { workspaceId: result.workspaceId } : {}),
            },
            signal,
          ),
        );
      return { delivery: outcome.delivery === "duplicate" ? "sent" : outcome.delivery };
    },
  };
}
