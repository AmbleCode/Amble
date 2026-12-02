import {
  ManagerLifecycleRequestSchema,
  type ManagerLifecycleRequest,
} from "@getpaseo/protocol/manager-lifecycle";
import { requestLocalOwnerForCapturedDaemon } from "../../../daemon/local-owner-http.js";

/** Uses the captured native Owner pipe, including the existing managed-TCP secondary pipe. */
export function requestManagerLifecycleStop(
  target: { home: string; listen: string | null; desktopManaged: boolean },
  request: ManagerLifecycleRequest,
  signal: AbortSignal,
): Promise<unknown> {
  return requestLocalOwnerForCapturedDaemon(
    "manager-lifecycle",
    "/stop-if-idle",
    target,
    ManagerLifecycleRequestSchema.parse(request),
    signal,
  );
}
