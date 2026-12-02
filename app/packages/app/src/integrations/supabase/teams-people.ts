import {
  PEOPLE_CODES,
  PeopleRequestSchema,
  PeopleResponseSchema,
  peopleFailure,
  type PeopleResponse,
} from "@getpaseo/protocol/account-teams";

const MAX_REQUEST_BYTES = 32 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const DEADLINE_MS = 15_000;

export interface PeopleAuthorization {
  readonly userId: string;
  readonly accessToken: string;
  readonly signal: AbortSignal;
}

/** Fixed account service only. The caller supplies an existing private session. */
export function createPeopleTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const endpoint = `${config.projectUrl}/rest/v1/rpc/lyre_teams_exchange`;
  return async (input: unknown, identity: PeopleAuthorization): Promise<PeopleResponse> => {
    if (identity.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const parsed = PeopleRequestSchema.safeParse(input);
    if (!parsed.success) throw new Error("TEAMS_PEOPLE_INVALID");
    if (parsed.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const body = JSON.stringify({ p_request: parsed.data.command });
    if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES)
      throw new Error("TEAMS_PEOPLE_LIMIT");

    const controller = new AbortController();
    const retire = () => controller.abort();
    identity.signal.addEventListener("abort", retire, { once: true });
    // Recheck after subscribing: account retirement may race listener installation.
    if (identity.signal.aborted) retire();
    const timer = setTimeout(retire, DEADLINE_MS);
    let stopWaiting!: () => void;
    const stopped = new Promise<never>((_, reject) => {
      stopWaiting = () =>
        reject(
          new Error(identity.signal.aborted ? "ACCOUNT_AUTH_REQUIRED" : "TEAMS_PEOPLE_UNAVAILABLE"),
        );
      controller.signal.addEventListener("abort", stopWaiting, { once: true });
      if (controller.signal.aborted) stopWaiting();
    });

    try {
      return await Promise.race([dispatch(), stopped]);
    } catch (error) {
      if (identity.signal.aborted) {
        // eslint-disable-next-line preserve-caught-error -- Account retirement must discard the private provider response/cause.
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      }
      throw peopleFailure(error);
    } finally {
      clearTimeout(timer);
      identity.signal.removeEventListener("abort", retire);
      controller.signal.removeEventListener("abort", stopWaiting);
      controller.abort();
    }

    async function dispatch(): Promise<PeopleResponse> {
      if (controller.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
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
        body,
      });
      const text = await readBounded(response, controller.signal);
      if (!response.ok) {
        let message: unknown;
        if (text.length <= 4096) {
          try {
            const value: unknown = JSON.parse(text);
            if (value && typeof value === "object" && !Array.isArray(value))
              message = (value as { message?: unknown }).message;
          } catch {
            // Backend response details are discarded, never attached to an error.
          }
        }
        throw new Error(
          PEOPLE_CODES.find((code) => code === message) ?? "TEAMS_PEOPLE_UNAVAILABLE",
        );
      }
      const result = PeopleResponseSchema.safeParse(JSON.parse(text));
      if (!result.success) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      if (result.data.userId !== identity.userId) throw new Error("ACCOUNT_AUTH_REQUIRED");
      return result.data;
    }
  };
}

async function readBounded(response: Response, signal: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      if (signal.aborted) throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("TEAMS_PEOPLE_LIMIT");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
