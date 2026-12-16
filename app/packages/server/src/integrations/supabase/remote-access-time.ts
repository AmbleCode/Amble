import type { RemoteTimeClient } from "../../features/remote-routes/remote-access-time/index.js";
import { RemoteTimeUnavailable } from "../../features/remote-routes/remote-access-time/index.js";

/** Deliberately discard upstream causes: response parsing can contain secrets. */
function redactedFailure(error: unknown, aborted: boolean): Error {
  return error instanceof RemoteTimeUnavailable || aborted
    ? new RemoteTimeUnavailable()
    : new Error("PREVIEW_PAID_REQUIRED");
}

/** Uses only the existing host account owner; never forwards a viewer's bearer. */
export function createRemoteAccessTimeClient(dependencies: {
  account: { projectUrl: string; publishableKey: string } | undefined;
  authorization(): { token: string; hostId: string | null } | null;
  fetch?: typeof fetch;
}): RemoteTimeClient {
  return {
    async request(streamId, action, sequence, surface) {
      const account = dependencies.account;
      const authorization = dependencies.authorization();
      if (!account || !authorization?.hostId) throw new Error("PREVIEW_PAID_REQUIRED");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      timer.unref();
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      try {
        const response = await (dependencies.fetch ?? fetch)(
          `${account.projectUrl}/rest/v1/rpc/lyre_remote_access_time`,
          {
            method: "POST",
            redirect: "error",
            signal: controller.signal,
            headers: {
              apikey: account.publishableKey,
              Authorization: `Bearer ${authorization.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              p_host_id: authorization.hostId,
              p_stream_id: streamId,
              p_action: action,
              p_sequence: sequence,
              // Named only by a host without a paid plan; every other request is unchanged.
              ...(surface ? { p_surface: surface } : {}),
            }),
          },
        ).catch(() => {
          throw new RemoteTimeUnavailable();
        });
        if (response.status >= 500 || response.status === 429) throw new RemoteTimeUnavailable();
        if (
          !response.ok ||
          !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")
        )
          throw new Error("PREVIEW_PAID_REQUIRED");
        reader = response.body?.getReader();
        if (!reader) throw new Error("PREVIEW_PAID_REQUIRED");
        const chunks: Uint8Array[] = [];
        let length = 0;
        while (true) {
          const { value, done } = await reader.read().catch(() => {
            throw new RemoteTimeUnavailable();
          });
          if (done) break;
          length += value.byteLength;
          if (length > 8192 || controller.signal.aborted) throw new Error("PREVIEW_PAID_REQUIRED");
          chunks.push(value);
        }
        return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
      } catch (error) {
        throw redactedFailure(error, controller.signal.aborted);
      } finally {
        clearTimeout(timer);
        controller.abort();
        void reader?.cancel().catch(() => {});
      }
    },
  };
}
