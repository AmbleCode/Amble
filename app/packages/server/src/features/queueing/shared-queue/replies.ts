import type { SessionInboundMessage } from "../../../server/messages.js";

/** Requests that `shared_queue_response`, the queue snapshot, answers. */
export const SHARED_QUEUE_SNAPSHOT_REQUESTS = [
  "shared_queue_publish_request",
  "shared_queue_list_request",
  "shared_queue_cancel_request",
  "shared_queue_edit_request",
] as const satisfies readonly SessionInboundMessage["type"][];
