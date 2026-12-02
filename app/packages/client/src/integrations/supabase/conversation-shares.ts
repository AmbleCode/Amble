import {
  ConversationShareCommandSchema,
  ConversationShareIdSchema,
  ConversationShareResultSchema,
  ConversationShareResolvedSchema,
  CreatedConversationShareSchema,
  ConversationShareListSchema,
  ConversationShareRevokedSchema,
  conversationShareFailure,
  CONVERSATION_SHARE_CODES,
  type ConversationShareCommand,
  type ConversationShareResult,
  type ConversationShareResolved,
} from "@getpaseo/protocol/conversation-shares";

export interface ConversationShareAuthorization {
  accessToken: string;
  signal: AbortSignal;
}

/** A fixed account service, separate from host credentials and the shared snapshot's source. */
export function createConversationSharesTransport(
  config: { projectUrl: string; publishableKey: string },
  fetcher: typeof fetch = fetch,
) {
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl) || !config.publishableKey)
    throw new Error("SESSION_LINK_SETUP_REQUIRED");
  const endpoint = `${config.projectUrl}/functions/v1/amble-conversation-shares`;
  async function request(
    path: string,
    input: unknown,
    identity: ConversationShareAuthorization,
  ): Promise<unknown> {
    if (!identity.accessToken || identity.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const controller = new AbortController();
    const abort = () => controller.abort();
    identity.signal.addEventListener("abort", abort, { once: true });
    let rejectStop!: (error: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectStop = reject;
    });
    const stop = () =>
      rejectStop(
        new Error(identity.signal.aborted ? "ACCOUNT_AUTH_REQUIRED" : "SESSION_LINK_UNAVAILABLE"),
      );
    controller.signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(abort, 20_000);
    try {
      return await Promise.race([dispatch(), stopped]);
    } catch (error) {
      throw conversationShareFailure(error);
    } finally {
      clearTimeout(timer);
      identity.signal.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", stop);
      controller.abort();
    }
    async function dispatch() {
      const body = JSON.stringify(input);
      if (new TextEncoder().encode(body).length > 4 * 1024 * 1024 + 4096)
        throw new Error("SESSION_LINK_INVALID");
      const response = await fetcher(endpoint + path, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${identity.accessToken}`,
          "Content-Type": "application/json",
        },
        body,
      });
      const reader = response.body?.getReader();
      if (!reader) throw new Error("SESSION_LINK_UNAVAILABLE");
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          controller.signal.throwIfAborted();
          const next = await reader.read();
          if (next.done) break;
          size += next.value.byteLength;
          if (size > 4 * 1024 * 1024 + 4096) throw new Error("SESSION_LINK_UNAVAILABLE");
          chunks.push(next.value);
        }
      } finally {
        void reader.cancel().catch(() => undefined);
      }
      if (controller.signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!response.ok) {
        const code = value && typeof value === "object" && "code" in value ? value.code : null;
        throw new Error(
          CONVERSATION_SHARE_CODES.find((known) => known === code) ?? "SESSION_LINK_UNAVAILABLE",
        );
      }
      return value;
    }
  }
  return {
    async exchange(
      input: ConversationShareCommand,
      identity: ConversationShareAuthorization,
    ): Promise<ConversationShareResult> {
      if (!identity.accessToken || identity.signal.aborted)
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      const command = ConversationShareCommandSchema.safeParse(input);
      if (!command.success) throw new Error("SESSION_LINK_INVALID");
      const result = await request("", command.data, identity);
      const schema =
        command.data.action === "create"
          ? CreatedConversationShareSchema
          : command.data.action === "list"
            ? ConversationShareListSchema
            : ConversationShareRevokedSchema;
      const parsed = schema.safeParse(result);
      if (!parsed.success) throw new Error("SESSION_LINK_UNAVAILABLE");
      return ConversationShareResultSchema.parse(parsed.data);
    },
    async resolve(input: {
      id: string;
      secret: string;
      signal: AbortSignal;
    }): Promise<ConversationShareResolved> {
      if (
        !ConversationShareIdSchema.safeParse(input.id).success ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.secret)
      )
        throw new Error("SESSION_LINK_INVALID");
      const result = ConversationShareResolvedSchema.safeParse(
        await request(
          "/resolve",
          { id: input.id },
          { accessToken: input.secret, signal: input.signal },
        ),
      );
      if (!result.success || Date.parse(result.data.expiresAt) <= Date.now())
        throw new Error("SESSION_LINK_NOT_FOUND");
      return result.data;
    },
  };
}
