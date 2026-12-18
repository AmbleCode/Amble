export type { ProviderInstallSnapshot } from "@getpaseo/protocol/provider-install";
export interface ProviderInstallationHost {
  check(provider: string): Promise<boolean>;
  inspect?(provider: string): Promise<{
    installedVersion: string | null;
    source: "managed" | "system" | "custom" | "missing";
    /** Private host-only receipt metadata; never included in the public snapshot. */
    installedRevision?: number | null;
    /** Amble's own copy whose program file is gone; reinstalling repairs it. Host-only. */
    missing?: boolean;
  }>;
  configuration(provider: string): Promise<string>;
  activate(
    provider: string,
    expectedConfig: string,
    command: string[],
    runtimePath: string,
    environmentDefaults?: Record<string, string>,
  ): Promise<void>;
  rollback?(provider: string, expectedConfig: string): Promise<boolean>;
  close(): Promise<void>;
}
