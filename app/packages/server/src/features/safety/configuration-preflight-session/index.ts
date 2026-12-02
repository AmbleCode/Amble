import { createHash } from "node:crypto";
import {
  ConfigurationPreflightRequestSchema,
  type ConfigurationPreflightRequest,
  type ConfigurationPreflightResponse,
} from "@getpaseo/protocol/configuration-preflight";
import { scanSelectedConfiguration } from "../configuration-preflight/index.js";

export interface ConfigurationPreflightSessionAccess {
  /** Captured original authenticated owner and optional selected-project authority. */
  authorize(): Promise<boolean>;
  current(): boolean;
}
export interface ConfigurationPreflightSessionPorts {
  /** Session checks daemon.manage before parsing selected file text. No request-supplied authority. */
  authorize(
    request: ConfigurationPreflightRequest,
  ): Promise<ConfigurationPreflightSessionAccess | null>;
  /** Existing exact-selected plugin/catalog/import/MCP owner only, never an arbitrary path. */
  readSelected(
    selection: ConfigurationPreflightRequest["selection"],
    projectId?: string,
    signal?: AbortSignal,
  ): Promise<unknown>;
  emit(response: ConfigurationPreflightResponse): void;
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function createConfigurationPreflightSession(ports: ConfigurationPreflightSessionPorts) {
  const lifetime = new AbortController();
  let pending = 0;
  const replies = new WeakMap<
    ConfigurationPreflightResponse,
    {
      access: ConfigurationPreflightSessionAccess;
      request: ConfigurationPreflightRequest;
      signal: AbortSignal;
      digest: string;
      checking: boolean;
      admitted: boolean;
    }
  >();
  const check = async (access: ConfigurationPreflightSessionAccess, signal: AbortSignal) => {
    if (
      signal.aborted ||
      !access.current() ||
      !(await access.authorize()) ||
      signal.aborted ||
      !access.current()
    )
      throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
  };
  const inspect = async (request: ConfigurationPreflightRequest, signal: AbortSignal) => {
    const snapshot =
      request.draft ?? (await ports.readSelected(request.selection, request.projectId, signal));
    return scanSelectedConfiguration(snapshot);
  };
  return {
    async handle(raw: ConfigurationPreflightRequest, requestSignal?: AbortSignal) {
      if (lifetime.signal.aborted) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
      if (pending >= 4) throw new Error("CONFIGURATION_PREFLIGHT_BUSY");
      pending++;
      const signal = AbortSignal.any([lifetime.signal, ...(requestSignal ? [requestSignal] : [])]);
      try {
        const access = await ports.authorize(raw);
        if (!access) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
        await check(access, signal);
        const parsed = ConfigurationPreflightRequestSchema.safeParse(raw);
        if (!parsed.success) throw new Error("CONFIGURATION_PREFLIGHT_INVALID");
        const request = parsed.data;
        if (
          request.draft &&
          (request.draft.kind !== request.selection.kind ||
            (request.selection.kind === "setup-import" &&
              request.draft.version !== request.selection.id))
        )
          throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
        const result = await inspect(request, signal);
        await check(access, signal);
        const response: ConfigurationPreflightResponse = {
          type: "host.configuration.preflight.response",
          payload: {
            requestId: request.requestId,
            ...(request.projectId ? { projectId: request.projectId } : {}),
            selection: request.selection,
            result,
          },
        };
        replies.set(response, {
          access,
          request,
          signal,
          digest: hash(response),
          checking: false,
          admitted: false,
        });
        ports.emit(response);
      } finally {
        pending--;
      }
    },
    async authorizeReply(response: ConfigurationPreflightResponse) {
      const proof = replies.get(response);
      if (!proof || proof.checking || proof.admitted || hash(response) !== proof.digest)
        return false;
      proof.checking = true;
      try {
        await check(proof.access, proof.signal);
        if (!proof.request.draft) {
          const current = await inspect(proof.request, proof.signal);
          if (
            current.binding !== response.payload.result.binding ||
            current.status !== response.payload.result.status
          )
            throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
        }
        await check(proof.access, proof.signal);
        proof.admitted = hash(response) === proof.digest;
        return proof.admitted;
      } catch {
        replies.delete(response);
        return false;
      }
    },
    consumeReply(response: ConfigurationPreflightResponse) {
      const proof = replies.get(response);
      replies.delete(response);
      return (
        !!proof?.admitted &&
        !proof.signal.aborted &&
        proof.access.current() &&
        hash(response) === proof.digest
      );
    },
    dispose() {
      lifetime.abort();
    },
  };
}
