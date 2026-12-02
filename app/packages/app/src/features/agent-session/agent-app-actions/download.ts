import {
  WorkflowDownloadPathSchema,
  type WorkflowDownloadOutcome,
  type WorkflowDownloadRequest,
} from "@getpaseo/protocol/browser-automation/workflows";
import type { AgentDownloadReceipt, AgentDownloadReceipts } from "./receipts";

export interface AgentDownloadState {
  id: string;
  status: "downloading" | "complete" | "handed-off" | "error" | "cancelled";
  /** True only after the receiving desktop acknowledges its local save. */
  savedOnReceivingDevice: boolean;
}
export interface AgentDownloadPort {
  current(): boolean;
  start(input: { path: string; fileName: string }): string | undefined;
  read(id: string): AgentDownloadState | null;
  receipts: AgentDownloadReceipts;
}

function downloadOutcomeStatus(state: AgentDownloadState): WorkflowDownloadOutcome["status"] {
  switch (state.status) {
    case "downloading":
      return "in-progress";
    case "error":
      return "failed";
    case "complete":
      return state.savedOnReceivingDevice ? "complete" : "handed-off";
    default:
      return state.status;
  }
}

/** Inert future model: no mounted caller, file/save port or original-source authority. */
export function createAgentDownloadOwner(port: AgentDownloadPort) {
  let disposed = false;
  const current = () => !disposed && port.current();
  const fail = (
    requestId: string,
    code: NonNullable<WorkflowDownloadOutcome["code"]>,
    status: "failed" | "unknown" = "failed",
  ): WorkflowDownloadOutcome => ({ requestId, status, code });
  const report = (requestId: string, receipt: AgentDownloadReceipt): WorkflowDownloadOutcome => {
    if (!receipt.downloadId) return fail(requestId, "workflow_download_unknown", "unknown");
    const state = port.read(receipt.downloadId);
    if (!current()) return fail(requestId, "workflow_download_stale", "unknown");
    if (!state || state.id !== receipt.downloadId)
      return fail(requestId, "workflow_download_unknown", "unknown");
    const status = downloadOutcomeStatus(state);
    return {
      requestId,
      status,
      downloadId: receipt.downloadId,
      ...(status === "failed" ? { code: "workflow_download_failed" as const } : {}),
    };
  };
  return {
    async request(input: WorkflowDownloadRequest): Promise<WorkflowDownloadOutcome> {
      if (!current()) return fail(input.requestId, "workflow_download_unavailable");
      const parsed = WorkflowDownloadPathSchema.safeParse(input.path);
      if (!parsed.success) return fail(input.requestId, "workflow_download_invalid_path");
      const path = parsed.data.replace(/\\/g, "/");
      const claimed = await port.receipts.claim(input.requestId, path);
      if (claimed.kind === "unavailable")
        return fail(input.requestId, "workflow_download_unavailable");
      if (!current()) return fail(input.requestId, "workflow_download_stale", "unknown");
      const receipt = claimed.receipt;
      if (claimed.kind === "existing") {
        if (receipt.path !== path) return fail(input.requestId, "workflow_download_invalid_path");
        return report(input.requestId, receipt);
      }
      try {
        receipt.downloadId = port.start({ path, fileName: path.split("/").at(-1)! });
        if (!receipt.downloadId || !(await port.receipts.update(input.requestId, receipt)))
          return fail(input.requestId, "workflow_download_unknown", "unknown");
        if (!current()) return fail(input.requestId, "workflow_download_stale", "unknown");
        return receipt.downloadId
          ? { requestId: input.requestId, status: "requested", downloadId: receipt.downloadId }
          : fail(input.requestId, "workflow_download_unknown", "unknown");
      } catch {
        // The owner may have dispatched before throwing; retry must inspect this receipt.
        return fail(input.requestId, "workflow_download_unknown", "unknown");
      }
    },
    dispose() {
      disposed = true;
    },
  };
}
