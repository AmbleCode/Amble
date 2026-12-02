import {
  ManagerInputSchema,
  ManagerResultSchema,
  type ManagerInput,
  type ManagerResult,
  type ManagerSnapshot,
} from "@getpaseo/protocol/manager";
import { ManagerError, type ManagerAuthority } from "../manager/index.js";

export interface ManagerRequestService {
  handle(input: ManagerInput, authority: ManagerAuthority): Promise<ManagerSnapshot>;
}

/** The session retains transport ownership; this boundary returns only qualified feature data. */
export async function managerRequest(
  service: ManagerRequestService | undefined,
  input: ManagerInput,
  authority: ManagerAuthority,
): Promise<ManagerResult> {
  if (!service)
    return {
      ok: false,
      code: "MANAGER_UNAVAILABLE",
      message: "Manager is unavailable on this computer.",
      uncertain: false,
    };
  try {
    authority.assertCurrent();
    const snapshot = await service.handle(ManagerInputSchema.parse(input), authority);
    await authority.recheck();
    authority.assertCurrent();
    return ManagerResultSchema.parse({ ok: true, snapshot });
  } catch (error) {
    const code = error instanceof ManagerError ? error.code : "MANAGER_INVALID_REQUEST";
    return {
      ok: false,
      code,
      message:
        error instanceof ManagerError ? error.message : "Manager could not complete this request.",
      uncertain: code === "MANAGER_EXECUTION_UNCERTAIN" || code === "MANAGER_RESOLUTION_UNCERTAIN",
    };
  }
}
