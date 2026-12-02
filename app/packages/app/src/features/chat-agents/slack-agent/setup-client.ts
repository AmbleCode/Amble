import { z } from "zod";
import { SlackAgentConnectionConfigSchema } from "@getpaseo/protocol/slack-agent";

const identity = {
  connectionId: z.string().min(1).max(160),
  installationId: z.string().min(1).max(160),
  teamId: z.string().regex(/^T[A-Z0-9]{2,40}$/),
  userId: z.string().regex(/^[UW][A-Z0-9]{2,40}$/),
  accountId: z.string().uuid(),
};
export const SlackSetupPreviewSchema = z.object({
  ...identity,
  chatEnabled: z.boolean(),
  channels: z.array(z.object({ channelId: z.string(), projectId: z.string().nullable() })).max(100),
  enabled: z.boolean(),
  availableChannels: z
    .array(
      z.object({
        channelId: z.string().regex(/^[CGD][A-Z0-9]{2,40}$/),
        name: z.string().min(1).max(160),
      }),
    )
    .max(100),
});
export type SlackSetupPreview = z.infer<typeof SlackSetupPreviewSchema>;
export type SlackSetupCredential = Omit<SlackSetupPreview, "availableChannels"> & {
  connectionToken: string;
};

export function slackSetupEndpoint() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  return url && /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)
    ? `${url}/functions/v1/amble-slack`
    : null;
}

async function readSetupResponse(response: Response, signal: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader();
  let body: string;
  if (reader) {
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (signal.aborted || size > 64_000) throw new Error("SLACK_SETUP_RESPONSE_INVALID");
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } else {
    // Native fetch has no reader. The fixed service also bounds its response body.
    body = await response.text();
    if (body.length > 64_000 || signal.aborted) throw new Error("SLACK_SETUP_RESPONSE_INVALID");
  }
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new Error("SLACK_SETUP_RESPONSE_INVALID");
  }
}

export function createSlackSetupClient(endpoint: string, request: typeof fetch = fetch) {
  // Setup credentials are sent only to the configured account service.
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/amble-slack$/.test(endpoint))
    throw new Error("SLACK_SERVICE_UNAVAILABLE");
  async function post(path: string, setupCode: string) {
    if (!/^[A-Za-z0-9_-]{32,512}$/.test(setupCode)) throw new Error("SLACK_SETUP_CODE_INVALID");
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await request(`${endpoint}/connections/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setupCode }),
        signal: controller.signal,
        redirect: "error",
        credentials: "omit",
      });
      if (!response.ok) throw new Error("SLACK_SETUP_CODE_UNAVAILABLE");
      return await readSetupResponse(response, controller.signal);
    } finally {
      clearTimeout(deadline);
    }
  }
  return {
    async inspect(code: string): Promise<SlackSetupPreview> {
      return SlackSetupPreviewSchema.parse(await post("inspect", code));
    },
    async consume(code: string): Promise<SlackSetupCredential> {
      const value = z
        .object({
          ...identity,
          connectionToken: z.string().min(32).max(512),
          chatEnabled: z.boolean(),
          channels: SlackSetupPreviewSchema.shape.channels,
          enabled: z.boolean(),
        })
        .parse(await post("consume", code));
      // Qualify the credential with the same public contract used by the host.
      SlackAgentConnectionConfigSchema.parse({ ...value, endpoint, provider: "claude" });
      return value;
    },
  };
}
