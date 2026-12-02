import type { NativeMcpState } from "@getpaseo/protocol/tool-connection-diagnostics";
import { z } from "zod";

const ClaudeStatus = z
  .array(
    z.object({
      name: z.string(),
      status: z.enum(["connected", "failed", "needs-auth", "pending", "disabled"]),
    }),
  )
  .max(128);
export function claudeNativeMcpStatus(
  value: unknown,
  name: string,
  canReconnect: boolean,
): NativeMcpState {
  const parsed = ClaudeStatus.safeParse(value);
  if (!parsed.success) return { status: "unknown", authentication: "unknown", reconnect: false };
  const server = parsed.data.find((entry) => entry.name === name);
  if (!server) return { status: "missing", authentication: "unknown", reconnect: false };
  return {
    status: server.status,
    authentication: server.status === "needs-auth" ? "required" : "unknown",
    reconnect: canReconnect && (server.status === "failed" || server.status === "pending"),
  };
}
const CodexStatus = z.object({
  data: z
    .array(
      z.object({
        name: z.string(),
        authStatus: z.enum(["unknown", "unsupported", "notLoggedIn", "bearerToken", "oAuth"]),
        runtimeStatus: z
          .enum([
            "notStarted",
            "starting",
            "connected",
            "authenticationRequired",
            "failed",
            "cancelled",
            "disabled",
          ])
          .nullable()
          .optional(),
      }),
    )
    .max(128),
  nextCursor: z.string().nullable().optional(),
});
function codexAuthentication(
  server: z.infer<typeof CodexStatus>["data"][number],
): NativeMcpState["authentication"] {
  if (server.authStatus === "notLoggedIn" || server.runtimeStatus === "authenticationRequired")
    return "required";
  if (server.authStatus === "unsupported") return "unsupported";
  return "unknown";
}
export function codexNativeMcpStatus(value: unknown, name: string): NativeMcpState {
  const parsed = CodexStatus.safeParse(value);
  if (!parsed.success || parsed.data.nextCursor)
    return { status: "unknown", authentication: "unknown", reconnect: false };
  const server = parsed.data.data.find((entry) => entry.name === name);
  if (!server) return { status: "missing", authentication: "unknown", reconnect: false };
  const states = {
    notStarted: "unknown",
    starting: "pending",
    connected: "connected",
    authenticationRequired: "needs-auth",
    failed: "failed",
    cancelled: "failed",
    disabled: "disabled",
  } as const;
  return {
    status: server.runtimeStatus ? states[server.runtimeStatus] : "unknown",
    authentication: codexAuthentication(server),
    reconnect: false,
  };
}
