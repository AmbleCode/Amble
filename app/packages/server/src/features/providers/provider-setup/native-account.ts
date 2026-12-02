import type { ProviderSetupState } from "@getpaseo/protocol/provider-setup";

/** Native setup owns its process and exposes only bounded, sanitized metadata. */
export type NativeAccountSetupStatus = Pick<
  ProviderSetupState,
  "auth" | "accountServices" | "accountService" | "diagnosticCode" | "verificationUrl" | "userCode"
>;
export interface NativeAccountSetup {
  check(): Promise<NativeAccountSetupStatus>;
  login(): Promise<NativeAccountSetupStatus>;
  cancel(): Promise<void>;
}
export interface NativeAccountSetupInput {
  service?: string;
  cwd?: string;
  openUrl?: (url: string) => Promise<void> | void;
}
