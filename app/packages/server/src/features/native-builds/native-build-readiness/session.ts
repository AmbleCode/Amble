import { randomUUID } from "node:crypto";
import {
  NativeBuildReadinessRequestSchema,
  type NativeBuildReadinessResponse,
} from "@getpaseo/protocol/native-build-readiness";
import type { NativeBuildReadinessIntentAuthority } from "./types.js";
import type { NativeBuildReadinessService } from "./service.js";

export interface NativeBuildReadinessSessionOptions {
  service: NativeBuildReadinessService;
  authority: NativeBuildReadinessIntentAuthority;
  emit(message: NativeBuildReadinessResponse): void;
}
export function createNativeBuildReadinessSession(options: NativeBuildReadinessSessionOptions) {
  const sessionId = randomUUID();
  const sourceIdentities = new WeakMap<object, string>();
  const ownedIdentities = new Set<string>([sessionId]);
  const identityFor = (source?: object) => {
    if (!source) return sessionId;
    let identity = sourceIdentities.get(source);
    if (!identity) {
      identity = randomUUID();
      sourceIdentities.set(source, identity);
      ownedIdentities.add(identity);
    }
    return identity;
  };
  const revokeOwned = () =>
    Promise.allSettled(
      [...ownedIdentities].map((identity) => options.service.revokeSession(identity)),
    );
  const lifetime = new AbortController();
  const tasks = new Set<Promise<void>>();
  const handle = async (message: unknown) => {
    const parsed = NativeBuildReadinessRequestSchema.safeParse(message);
    if (!parsed.success || lifetime.signal.aborted) return;
    const request = parsed.data;
    let result: NativeBuildReadinessResponse["payload"]["result"] = {
      kind: "failed",
      inspectionId: request.inspectionId,
      code: "NATIVE_BUILD_READINESS_DENIED",
    };
    try {
      const supplied = await options.authority(request.workspaceId, request.binding.intent);
      if (
        supplied &&
        !lifetime.signal.aborted &&
        !supplied.signal.aborted &&
        supplied.current() &&
        (await supplied.authorize())
      ) {
        const signal = AbortSignal.any([supplied.signal, lifetime.signal]);
        const authority = { ...supplied, sessionId: identityFor(supplied.source), signal };
        result = await options.service.request(request, authority);
        if (
          signal.aborted ||
          !supplied.current() ||
          !(await supplied.authorize()) ||
          signal.aborted ||
          !supplied.current()
        )
          result = {
            kind: "failed",
            inspectionId: request.inspectionId,
            code: "NATIVE_BUILD_READINESS_DENIED",
          };
      }
    } catch {
      result = {
        kind: "failed",
        inspectionId: request.inspectionId,
        code: "NATIVE_BUILD_READINESS_DENIED",
      };
    }
    if (!lifetime.signal.aborted)
      options.emit({
        type:
          request.type === "native.build.readiness.inspect.request"
            ? "native.build.readiness.inspect.response"
            : "native.build.readiness.cancel.response",
        payload: { requestId: request.requestId, workspaceId: request.workspaceId, result },
      });
  };
  return {
    dispatch(message: unknown): Promise<void> | undefined {
      if (
        !message ||
        typeof message !== "object" ||
        !("type" in message) ||
        (message.type !== "native.build.readiness.inspect.request" &&
          message.type !== "native.build.readiness.cancel.request")
      )
        return undefined;
      const task = handle(message);
      tasks.add(task);
      void task.finally(() => tasks.delete(task));
      return task;
    },
    revoke() {
      lifetime.abort();
      void revokeOwned();
    },
    async dispose() {
      lifetime.abort();
      await revokeOwned();
      await Promise.allSettled(tasks);
      ownedIdentities.clear();
    },
  };
}
