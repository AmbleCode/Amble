import { AgentPermissionRequestPayloadSchema } from "@getpaseo/protocol/messages";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { CrossHostAgentResult } from "@getpaseo/protocol/cross-host-agent-bridge";
import { stripSecretsFromText } from "../../diagnostics/error-history";

type PendingRequests = Required<
  Pick<CrossHostAgentResult, "pendingRequests" | "pendingRequestCount" | "pendingRequestsTruncated">
>;
const BUDGET = 8_000;
const SECRET_KEY =
  /password|passwd|pass[-_]?phrase|secret|token|authorization|api[-_]?key|cookie|credential|private[-_]?key|relayKey|daemonPublicKeyB64/i;

/** Project normalized requests without provider-private metadata or responding. */
export function inspectPendingRequests(requests: AgentPermissionRequest[]): PendingRequests {
  const pendingRequests: PendingRequests["pendingRequests"] = [];
  let remaining = BUDGET;
  for (const request of requests.slice(0, 16)) {
    let maxString = 4_000;
    let entry: PendingRequests["pendingRequests"][number];
    do {
      let truncated = false;
      let nodes = 512;
      const project = (value: unknown, depth = 0): unknown => {
        if (--nodes < 0 || depth > 8) {
          truncated = true;
          return "[truncated]";
        }
        if (typeof value === "string") {
          const redacted = stripSecretsFromText(value);
          if (redacted.length > maxString) truncated = true;
          return redacted.slice(0, maxString);
        }
        if (Array.isArray(value)) {
          const limit = Math.min(32, Math.max(1, Math.floor(maxString / 80)));
          if (value.length > limit) truncated = true;
          return value.slice(0, limit).map((item) => project(item, depth + 1));
        }
        if (value && typeof value === "object") {
          const keys = Object.keys(value);
          if (keys.length > 32) truncated = true;
          const projectedKeys = new Set<string>();
          return Object.fromEntries(
            keys.slice(0, 32).flatMap((key) => {
              const redactedKey = stripSecretsFromText(key);
              const projectedKey = redactedKey.slice(0, 200);
              if (redactedKey.length > 200) truncated = true;
              if (projectedKeys.has(projectedKey)) {
                truncated = true;
                return [];
              }
              projectedKeys.add(projectedKey);
              return [
                [
                  projectedKey,
                  SECRET_KEY.test(key) ? "[redacted]" : project(Reflect.get(value, key), depth + 1),
                ],
              ];
            }),
          );
        }
        return value;
      };
      const projected = {
        // Opaque identity is preserved exactly; oversized identities omit the row.
        id: request.id,
        provider: request.provider,
        name: request.name,
        kind: request.kind,
        ...(request.title !== undefined ? { title: project(request.title) } : {}),
        ...(request.description !== undefined ? { description: project(request.description) } : {}),
        ...(request.input !== undefined ? { input: project(request.input) } : {}),
        ...(request.detail !== undefined ? { detail: project(request.detail) } : {}),
        ...(request.actions !== undefined ? { actions: project(request.actions) } : {}),
        ...(request.suggestions !== undefined ? { suggestions: project(request.suggestions) } : {}),
      };
      // A detail whose required shape was truncated is explicitly omitted.
      if (!AgentPermissionRequestPayloadSchema.safeParse(projected).success) {
        delete projected.detail;
        delete projected.actions;
        delete projected.suggestions;
        truncated = true;
      }
      entry = { request: AgentPermissionRequestPayloadSchema.parse(projected), truncated };
      if (JSON.stringify(entry).length <= remaining) break;
      maxString = Math.floor(maxString / 2);
    } while (maxString >= 40);
    const size = JSON.stringify(entry).length;
    if (size > remaining) break;
    pendingRequests.push(entry);
    remaining -= size;
  }
  return {
    pendingRequests,
    pendingRequestCount: requests.length,
    pendingRequestsTruncated:
      pendingRequests.length < requests.length || pendingRequests.some((entry) => entry.truncated),
  };
}
