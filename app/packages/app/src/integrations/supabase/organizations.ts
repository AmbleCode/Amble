import {
  ORGANIZATION_CODES,
  OrganizationRequestSchema,
  OrganizationResponseSchema,
  organizationFailure,
  type OrganizationResponse,
} from "@getpaseo/protocol/account-organizations";

const MAX_RESPONSE_CHARS = 2 * 1024 * 1024;
const DEADLINE_MS = 15_000;

export interface OrganizationAuthorization {
  readonly userId: string;
  readonly accessToken: string;
  readonly signal: AbortSignal;
}

/**
 * Fixed account service only. The caller supplies an existing private session.
 * A timeout is an unknown result, so nothing here retries.
 */
export function createOrganizationTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const endpoint = `${config.projectUrl}/rest/v1/rpc/lyre_org_exchange`;
  return async (
    input: unknown,
    identity: OrganizationAuthorization,
  ): Promise<OrganizationResponse> => {
    if (identity.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const parsed = OrganizationRequestSchema.safeParse(input);
    if (!parsed.success) throw new Error("ORG_INVALID");
    if (parsed.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");

    const controller = new AbortController();
    const retire = () => controller.abort();
    identity.signal.addEventListener("abort", retire, { once: true });
    const timer = setTimeout(retire, DEADLINE_MS);
    try {
      const response = await fetcher(endpoint, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${identity.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_request: parsed.data.command }),
      });
      const text = await response.text();
      if (text.length > MAX_RESPONSE_CHARS) throw new Error("ORG_LIMIT");
      if (!response.ok) throw new Error(refusal(text));
      const result = OrganizationResponseSchema.safeParse(JSON.parse(text));
      if (!result.success) throw new Error("ORG_UNAVAILABLE");
      if (identity.signal.aborted || result.data.userId !== identity.userId)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      return result.data;
    } catch (error) {
      if (identity.signal.aborted) {
        // eslint-disable-next-line preserve-caught-error -- Account retirement must discard the private provider response/cause.
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      }
      throw organizationFailure(error);
    } finally {
      clearTimeout(timer);
      identity.signal.removeEventListener("abort", retire);
    }
  };
}

/** The service's refusal code, or "unavailable"; its other text is discarded. */
function refusal(text: string): string {
  try {
    const value = JSON.parse(text) as { message?: unknown } | null;
    return ORGANIZATION_CODES.find((code) => code === value?.message) ?? "ORG_UNAVAILABLE";
  } catch {
    return "ORG_UNAVAILABLE";
  }
}
