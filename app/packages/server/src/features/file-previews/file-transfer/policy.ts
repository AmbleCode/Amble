import {
  hostCapabilityDenial,
  type HostCapabilityDenial,
} from "../../remote-routes/remote-access/index.js";

export type FileTransferDenial = HostCapabilityDenial | "unavailable" | null;

type HostRemoteAccess = Parameters<typeof hostCapabilityDenial>[0];

/**
 * Why a remote connection may not send files to this computer. A local connection is never
 * refused; a remote one follows the host's saved remote-access policy for the owner role.
 * An unreadable policy fails closed as `unavailable`.
 */
export function resolveFileTransferDenial(
  isRemote: boolean,
  readPolicy: () => HostRemoteAccess,
): FileTransferDenial {
  if (!isRemote) return null;
  try {
    return hostCapabilityDenial(readPolicy(), "files", "owner");
  } catch {
    return "unavailable";
  }
}

/** Only the receiving computer's Files policy admits transferred files. */
export function allowsFileTransfer(denial: FileTransferDenial): boolean {
  return denial === null;
}

/**
 * Upload admission for one request. Only an explicit `file-transfer` upload is bound by the
 * Files policy; an ordinary workspace upload is not.
 */
export function uploadTransferPolicy(
  purpose: string | undefined,
  denial: FileTransferDenial,
): [boolean, FileTransferDenial] {
  const scoped = purpose === "file-transfer" ? denial : null;
  return [scoped === null, scoped];
}
