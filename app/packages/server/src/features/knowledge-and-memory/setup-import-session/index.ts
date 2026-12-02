import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type {
  SetupImportRequest,
  SetupImportPreview,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";

type ImportMessage = Extract<
  SessionInboundMessage,
  { type: "agent.skills.import.preview.request" | "agent.skills.import.apply.request" }
>;
interface Dependencies {
  allowed(): boolean;
  service(): {
    preview(request: SetupImportRequest): Promise<SetupImportPreview>;
    apply(
      request: SetupImportRequest,
      revision: string,
      acknowledgeScan?: boolean,
    ): Promise<SetupImportResult>;
  };
  emit(message: SessionOutboundMessage): void;
}

const safeCodes = new Set([
  "SETUP_IMPORT_DENIED",
  "SETUP_IMPORT_INVALID",
  "SETUP_IMPORT_INVALID_PATH",
  "SETUP_IMPORT_TOO_LARGE",
  "SETUP_IMPORT_EXECUTABLE_UNSUPPORTED",
  "SETUP_IMPORT_CREDENTIALS_DENIED",
  "SETUP_IMPORT_UNSAFE_PATH",
  "SETUP_IMPORT_PROJECT_UNAVAILABLE",
  "SETUP_IMPORT_SKILL_REQUIRED",
  "SETUP_IMPORT_INSTRUCTIONS_INVALID",
  "SETUP_IMPORT_READ_FAILED",
  "SETUP_IMPORT_WRITE_FAILED",
  "SETUP_IMPORT_PROJECT_CHANGED",
  "SETUP_IMPORT_CONFLICT",
  "SETUP_IMPORT_COMPANION_FAILED",
  "SETUP_IMPORT_DIRECTORY_FAILED",
  "SETUP_IMPORT_SCAN_ACK_REQUIRED",
]);

export function setupImportProjectAuthorizer(deps: {
  allowed(): boolean;
  resolveProject(projectId: string): Promise<unknown>;
}) {
  return async (projectId: string): Promise<boolean> => {
    if (!deps.allowed()) return false;
    const project = await deps.resolveProject(projectId);
    return !!project && deps.allowed();
  };
}

/** Composition supplies current owner authority and the project-scoped import owner. */
export async function handleSetupImport(message: ImportMessage, deps: Dependencies): Promise<void> {
  const deny = () =>
    deps.emit({
      type: "rpc_error",
      payload: {
        requestId: message.requestId,
        requestType: message.type,
        code: "SETUP_IMPORT_DENIED",
        error: "Setup import is unavailable for this connection.",
      },
    });
  if (!deps.allowed()) {
    deny();
    return;
  }
  try {
    const service = deps.service();
    if (message.type === "agent.skills.import.preview.request") {
      const preview = await service.preview(message.request);
      if (!deps.allowed()) {
        deny();
        return;
      }
      deps.emit({
        type: "agent.skills.import.preview.response",
        payload: { requestId: message.requestId, preview },
      });
    } else {
      const result = await service.apply(
        message.request,
        message.expectedRevision,
        message.acknowledgeScan === true,
      );
      if (!deps.allowed()) {
        deny();
        return;
      }
      deps.emit({
        type: "agent.skills.import.apply.response",
        payload: { requestId: message.requestId, result },
      });
    }
  } catch (error) {
    const code =
      error instanceof Error && safeCodes.has(error.message)
        ? error.message
        : "SETUP_IMPORT_FAILED";
    deps.emit({
      type: "rpc_error",
      payload: { requestId: message.requestId, requestType: message.type, code, error: code },
    });
  }
}
