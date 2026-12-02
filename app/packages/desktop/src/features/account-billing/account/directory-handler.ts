import { HostDirectoryReadRequestSchema } from "@getpaseo/protocol/host-directory";
import type { HostDirectoryReader } from "./directory-reader.js";

/** Auth stays in Main; the trusted app may only observe or refresh metadata. */
export function createHostDirectoryHandler(
  reader: HostDirectoryReader,
  trusted: (event: unknown) => boolean,
) {
  return async (event: unknown, input: unknown) => {
    if (!trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const request = HostDirectoryReadRequestSchema.safeParse(input);
    if (!request.success) throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
    return request.data.action === "status" ? reader.status() : reader.refresh();
  };
}
