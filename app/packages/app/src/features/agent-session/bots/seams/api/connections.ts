// The person's connected accounts. Read with the Connections screens; until then none are listed.
import type {
  ActionAuthorizations,
  ConnectedAccountPage,
  Connection,
  ConnectionPage,
  DisconnectPreview,
  ListConnectedAccountsParams,
  ListConnectionsParams,
} from "../../upstream/base/mobile/src/api/generated/model";
import { ApiError } from "../errors";

export async function listConnections(
  _organizationId: string,
  _personId: string,
  _params?: ListConnectionsParams,
): Promise<ConnectionPage> {
  return { connections: [], nextCursor: null };
}

export async function getConnection(
  _organizationId: string,
  _personId: string,
  appId: string,
): Promise<Connection> {
  throw new ApiError(`There is no connection to ${appId}.`, 404, "CONNECTION_NOT_FOUND");
}

export async function getConnectionDisconnectPreview(
  _organizationId: string,
  _personId: string,
  _appId: string,
): Promise<DisconnectPreview> {
  return { alsoEnds: [], uncheckedCount: 0 };
}

export async function getConnectionAuthorizations(
  _organizationId: string,
  _personId: string,
  _appId: string,
): Promise<ActionAuthorizations> {
  return { readable: false, reason: null, actions: [] };
}

export async function listConnectedAccounts(
  _organizationId: string,
  _personId: string,
  _appId: string,
  _params?: ListConnectedAccountsParams,
): Promise<ConnectedAccountPage> {
  return { accounts: [], nextCursor: null };
}
