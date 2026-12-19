import { z } from "zod";
import { CLOUD_WORKSPACE_CODES as C, CloudWorkspaceError } from "./cloud-workspace-errors.js";

/**
 * The paid Amble Cloud entitlement: included with Pro (wire tier `ai`) and Enterprise.
 * Business does not include Cloud (owner, 2026-11-17); the separate $15/month Cloud add-on
 * was removed, and only a still-running legacy add-on term keeps working until it ends.
 * `lyre_cloud_entitlement` is read on the caller's own access token, so the answer is
 * for exactly the signed-in account and the control service holds no billing secret.
 */
export interface CloudSubscriptionEntitlement {
  active: boolean;
  // COMPAT(cloudAddon): wire values are kept. `"ai"` is the tier id now used for Pro, and
  // `"addon"` is reported only by a legacy add-on term that has not ended. Remove the
  // `"addon"` member once the last legacy term expires.
  source: "ai" | "addon" | null;
  validUntil: number | null;
}

const ReplySchema = z
  .object({
    active: z.boolean(),
    // COMPAT(cloudAddon): `pro` is the newer spelling of `ai`; remove after 2027-06-30.
    source: z
      .enum(["ai", "pro", "addon"])
      .nullish()
      .transform((source) => (source === "pro" ? "ai" : source)),
    validUntil: z.string().max(40).nullish(),
  })
  .passthrough();

const MAX_REPLY_BYTES = 8192;

/** The response must be the exact JSON RPC reply, bounded and unredirected; anything else is unavailable. */
function assertEntitlementResponse(response: Response, url: string): void {
  if (response.status === 401 || response.status === 403) throw new CloudWorkspaceError(C.DENIED);
  const declared = response.headers.get("content-length");
  if (
    !response.ok ||
    response.redirected ||
    (response.url && response.url !== url) ||
    response.headers.get("content-type")?.split(";", 1)[0]?.trim() !== "application/json" ||
    !response.body ||
    (declared !== null && (!/^[0-9]+$/u.test(declared) || Number(declared) > MAX_REPLY_BYTES))
  )
    throw new CloudWorkspaceError(C.ENTITLEMENT_UNAVAILABLE);
}

async function readBoundedText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limit: number,
): Promise<string> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    length += result.value.byteLength;
    if (length > limit) throw new CloudWorkspaceError(C.ENTITLEMENT_UNAVAILABLE);
    chunks.push(result.value);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

export function createSupabaseCloudEntitlementReader(options: {
  projectUrl: string;
  publishableKey: string;
  fetcher?: typeof fetch;
}) {
  if (
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/u.test(options.projectUrl) ||
    !/^sb_publishable_[A-Za-z0-9_-]{16,512}$/u.test(options.publishableKey)
  )
    throw new CloudWorkspaceError(C.INVALID);
  const url = `${options.projectUrl}/rest/v1/rpc/lyre_cloud_entitlement`;
  const fetcher = options.fetcher ?? fetch;
  return async function read(accessToken: string): Promise<CloudSubscriptionEntitlement> {
    if (!/^[A-Za-z0-9._-]{20,8192}$/u.test(accessToken)) throw new CloudWorkspaceError(C.DENIED);
    const signal = AbortSignal.timeout(10000);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const response = await fetcher(url, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        signal,
        headers: {
          authorization: `Bearer ${accessToken}`,
          apikey: options.publishableKey,
          accept: "application/json",
          "content-type": "application/json",
        },
        body: "{}",
      });
      assertEntitlementResponse(response, url);
      reader = response.body!.getReader();
      const parsed = ReplySchema.safeParse(
        JSON.parse(await readBoundedText(reader, MAX_REPLY_BYTES)),
      );
      // A reply that is not the documented shape is unavailable, never an assumed answer.
      if (!parsed.success) throw new CloudWorkspaceError(C.ENTITLEMENT_UNAVAILABLE);
      const validUntil = parsed.data.validUntil ? Date.parse(parsed.data.validUntil) : Number.NaN;
      const active = parsed.data.active === true && Number.isFinite(validUntil);
      return {
        active,
        source: active ? (parsed.data.source ?? null) : null,
        validUntil: Number.isFinite(validUntil) ? validUntil : null,
      };
    } catch (error) {
      if (error instanceof CloudWorkspaceError) throw error;
      throw new CloudWorkspaceError(C.ENTITLEMENT_UNAVAILABLE);
    } finally {
      void reader?.cancel().catch(() => undefined);
    }
  };
}
