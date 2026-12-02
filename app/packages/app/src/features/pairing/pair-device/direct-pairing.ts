import { requestDirectOwner } from "@/features/remote-routes/remote-access/client";

export async function pairDirectHost(_baseUrl: string, _rawCode: string): Promise<string> {
  throw new Error(
    "OWNER_REPAIR_REQUIRED · Use Direct connection to verify the host's pairing code.",
  );
}
export function requestDirectPairing(baseUrl: string, signal?: AbortSignal): Promise<void> {
  return requestDirectOwner({ baseUrl }, signal);
}
