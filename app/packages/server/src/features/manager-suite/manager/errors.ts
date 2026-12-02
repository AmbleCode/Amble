import type { ManagerErrorCode } from "@getpaseo/protocol/manager";

const messages: Partial<Record<ManagerErrorCode, string>> = {
  MANAGER_STORAGE_FAILED: "Manager metadata is unavailable. Preserve its storage for recovery.",
  MANAGER_REVISION_CONFLICT: "Manager metadata changed. Refresh before saving this edit.",
  MANAGER_INVALID_REQUEST: "This request is invalid or already belongs to a different operation.",
  MANAGER_EXECUTION_UNCERTAIN:
    "Manager conversation allocation requires inspection. No replacement was created.",
  MANAGER_ACCESS_DENIED: "Manager access is unavailable or changed.",
  MANAGER_PROVIDER_UNSUPPORTED:
    "This provider is unavailable for the requested Manager role. Check Agent software and Amble tools on this computer, or choose another configured provider. Saved work is retained.",
  MANAGER_SCOPE_INVALID: "The specialist conversation placement is unavailable or changed.",
};

export class ManagerError extends Error {
  constructor(readonly code: ManagerErrorCode) {
    super(`${code}: ${messages[code] ?? "Manager operation is unavailable."}`);
    this.name = "ManagerError";
  }
}
