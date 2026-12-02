import {
  WorkspaceEnvironmentsRequestSchema,
  WorkspaceEnvironmentsResponseSchema,
  type EnvironmentData,
  type EnvironmentScope,
  type WorkspaceEnvironmentsResponse,
} from "@getpaseo/protocol/workspace-environments";
import { EnvironmentError, publicEnvironmentError } from "./errors.js";
import type { EnvironmentAccess } from "./ports.js";
import type { WorkspaceEnvironmentsService } from "./service.js";

export interface WorkspaceEnvironmentsSessionOptions {
  sessionId: string;
  service: WorkspaceEnvironmentsService;
  /** daemon.manage plus developer role, checked before parsing or dispatch. */
  authorized(): boolean;
  /** Check workspace belongs to project, both active, and current developer project grant. */
  authorizeScope(scope: EnvironmentScope): Promise<boolean>;
  /** Current permission snapshot, including project revocation and disconnected sessions. */
  authorizedNow(scope: EnvironmentScope): boolean;
  emit(response: WorkspaceEnvironmentsResponse): void;
}

/** Per-session boundary over a single host-owned service; no process, timer or manager construction. */
export function createWorkspaceEnvironmentsSession(options: WorkspaceEnvironmentsSessionOptions) {
  let disposed = false;
  const access: EnvironmentAccess = {
    sessionId: options.sessionId,
    async authorize(scope) {
      if (disposed || !options.authorized() || !(await options.authorizeScope(scope)))
        throw new EnvironmentError("ENVIRONMENT_DENIED");
    },
    assertCurrent(scope) {
      if (disposed || !options.authorized() || !options.authorizedNow(scope))
        throw new EnvironmentError("ENVIRONMENT_DENIED");
    },
  };
  return {
    async handle(raw: unknown): Promise<void> {
      let requestId = "invalid";
      // Extract only a bounded correlation ID; do not parse attacker content before host authorization.
      if (
        typeof raw === "object" &&
        raw !== null &&
        "requestId" in raw &&
        typeof raw.requestId === "string" &&
        /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(raw.requestId)
      )
        requestId = raw.requestId;
      try {
        if (disposed || !options.authorized()) throw new EnvironmentError("ENVIRONMENT_DENIED");
        const parsed = WorkspaceEnvironmentsRequestSchema.safeParse(raw);
        if (!parsed.success) throw new EnvironmentError("ENVIRONMENT_INVALID");
        const { scope, command } = parsed.data;
        await access.authorize(scope);
        let data: EnvironmentData;
        switch (command.kind) {
          case "list":
            data = await options.service.list(access, scope);
            break;
          case "save":
            data = await options.service.save(
              access,
              scope,
              command.expectedHash,
              command.contents,
            );
            break;
          case "review":
            data = {
              kind: "review",
              review: await options.service.review(access, scope, command.action, command.recipeId),
            };
            break;
          case "execute":
            data = {
              kind: "runtime",
              runtime: await options.service.execute(
                access,
                scope,
                command.reviewId,
                command.operationId,
              ),
            };
            break;
          case "cancel":
            data = {
              kind: "runtime",
              runtime: await options.service.cancel(access, scope, command.operationId),
            };
            break;
          case "connect":
            data = { kind: "connection", ...(await options.service.connect(access, scope)) };
            break;
        }
        access.assertCurrent(scope); // Outgoing recipe/command data is also project-scoped.
        options.emit(
          WorkspaceEnvironmentsResponseSchema.parse({
            type: "workspace.environments.response",
            payload: { requestId, ok: true, data },
          }),
        );
      } catch (error) {
        if (disposed) return;
        options.emit({
          type: "workspace.environments.response",
          payload: {
            requestId,
            ok: false,
            error: publicEnvironmentError(error),
          },
        });
      }
    },
    /** Call immediately on session close AND access revocation; cleanup does not require current grants. */
    async dispose(): Promise<void> {
      disposed = true;
      await options.service.disposeSession(options.sessionId);
    },
  };
}
