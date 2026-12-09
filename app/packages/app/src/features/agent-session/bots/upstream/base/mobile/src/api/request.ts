// Stands in for the request layer. Shared screens reach Amble's host only through the seams: there
// is no address, token or network call here, and a direct request is refused.
import { notAvailable } from "@/features/agent-session/bots/seams/errors";

export { ApiError } from "@/features/agent-session/bots/seams/errors";
export { DEPLOYMENT_ORGANIZATION_ID } from "@/features/agent-session/bots/seams/barrel";
export { ME, ORGANIZATION_ID } from "@/features/agent-session/bots/seams/principal";

export type ApiRequestInit = RequestInit & { anonymous?: boolean };

export async function apiRequest<T>(_url: string, _options?: ApiRequestInit): Promise<T> {
  throw notAvailable("A direct request");
}
