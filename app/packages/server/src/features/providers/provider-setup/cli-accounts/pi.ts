import type { NativeAccountSetupStatus } from "../index.js";

/** Pi's native RPC has no status/login contract; catalog discovery is not auth proof. */
export function checkPiCliAccountSetup(): NativeAccountSetupStatus {
  return { auth: "unknown", diagnosticCode: "PI_ACCOUNT_AUTH_UNSUPPORTED" };
}
