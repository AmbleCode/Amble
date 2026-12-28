import { readDesktopManagedLocalCredential } from "@/desktop/daemon/local-credential";
import type { HostConnection, HostProfile } from "@/types/host-connection";
import {
  connectToDaemon,
  getConnectionAuthFailureReason,
  getConnectionHelloRejection,
} from "@/utils/test-daemon-connection";
import { checkConnection, type ConnectionReport } from "./model";

export function runConnectionCheck(input: {
  host: HostProfile;
  connection: HostConnection;
}): Promise<ConnectionReport> {
  return checkConnection(input, {
    connect: ({ host, connection }) =>
      connectToDaemon(connection, {
        serverId: host.serverId,
        ...(host.password ? { password: host.password } : {}),
        localCredential: () =>
          readDesktopManagedLocalCredential({ serverId: host.serverId, connection }),
      }),
    readRefusal: (error) => ({
      passwordProblem: getConnectionAuthFailureReason(error),
      refused: getConnectionHelloRejection(error) !== null,
    }),
  });
}
