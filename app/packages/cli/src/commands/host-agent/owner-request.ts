import http from "node:http";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";
import { readDaemonInstance } from "@getpaseo/server/daemon-control";
import {
  CrossHostAgentRequestSchema,
  CrossHostAgentResultSchema,
  type CrossHostAgentRequest,
  type CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";

export async function requestCrossHostAgent(
  home: string,
  input: CrossHostAgentRequest,
): Promise<CrossHostAgentResult> {
  const request = CrossHostAgentRequestSchema.parse(input);
  const response = await postCrossHostAgentOwner(home, "/request", request);
  try {
    return CrossHostAgentResultSchema.parse(response);
  } catch {
    throw {
      code: "CROSS_HOST_INVALID_RESPONSE",
      message: "The local host returned an invalid response.",
    };
  }
}

export async function postCrossHostAgentOwner(
  home: string,
  route: string,
  input: unknown,
): Promise<unknown> {
  if (!["/request", "/approve-agent", "/revoke-agent"].includes(route))
    throw new Error("CROSS_HOST_INVALID_ROUTE");
  const instance = await readDaemonInstance(home);
  if (!instance || !instance.desktopManaged)
    throw {
      code: "CROSS_HOST_LOCAL_OWNER_REQUIRED",
      message: "A desktop-managed local host is required.",
    };
  const socketPath = desktopDaemonListen(home);
  return new Promise((resolve, reject) => {
    const call = http.request(
      {
        socketPath,
        path: "/api/cross-host-agent" + route,
        method: "POST",
        headers: { "content-type": "application/json" },
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => {
          body += chunk;
          if (body.length > 16_384) call.destroy(new Error("CROSS_HOST_RESPONSE_LIMIT"));
        });
        response.on("end", () => {
          if (response.statusCode !== 200) {
            reject({
              code:
                response.statusCode === 404
                  ? "CROSS_HOST_BRIDGE_UNSUPPORTED"
                  : "CROSS_HOST_REQUEST_DENIED",
              message: "The local host could not complete this cross-host request.",
            });
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch {
            reject({
              code: "CROSS_HOST_INVALID_RESPONSE",
              message: "The local host returned an invalid response.",
            });
          }
        });
      },
    );
    call.setTimeout(65_000, () => call.destroy(new Error("CROSS_HOST_REQUEST_TIMEOUT")));
    call.on("error", () =>
      reject({
        code: "CROSS_HOST_BRIDGE_UNAVAILABLE",
        message: "The local desktop owner channel is unavailable.",
      }),
    );
    call.end(JSON.stringify(input));
  });
}
