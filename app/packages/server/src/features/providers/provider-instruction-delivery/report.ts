/** Describes a configured transport boundary, never model compliance or authority. */
export interface ProviderInstructionDelivery {
  version: 1;
  channel:
    | "native-custom-instruction-directory"
    | "native-session-meta"
    | "plugin-session-config"
    | "unsupported";
  status: "configured" | "provider-owned" | "unsupported";
  scope: "session";
  nativeConsumption: "unverified";
  sameTurnCompaction: "unverified";
  diagnostic?:
    | "PROVIDER_INSTRUCTIONS_UNSUPPORTED"
    | "PROVIDER_INSTRUCTIONS_DISABLED"
    | "PROVIDER_INSTRUCTIONS_COMMAND_UNQUALIFIED"
    | "PROVIDER_INSTRUCTIONS_FILE_SYNTAX_UNSUPPORTED";
}

export function providerInstructionDelivery(
  channel: ProviderInstructionDelivery["channel"],
  diagnostic?: ProviderInstructionDelivery["diagnostic"],
): ProviderInstructionDelivery {
  let status: ProviderInstructionDelivery["status"] = "configured";
  if (channel === "unsupported") status = "unsupported";
  else if (channel === "plugin-session-config") status = "provider-owned";
  return {
    version: 1,
    channel,
    status,
    scope: "session",
    nativeConsumption: "unverified",
    sameTurnCompaction: "unverified",
    ...(diagnostic ? { diagnostic } : {}),
  };
}
