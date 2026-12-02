import {
  AccountDeletionRequestSchema,
  AccountDeletionResultSchema,
  type AccountDeletionRequest,
  type AccountDeletionResult,
} from "@getpaseo/protocol/account-deletion";

export interface DeletionReceipt {
  userId: string;
  receipt: string;
}
export interface DeletionIdentity {
  userId: string;
  generation: number;
}
export interface DeletionAuthorization extends DeletionIdentity {
  accessToken: string;
}
export interface DeletionReceiptStore {
  read(): Promise<DeletionReceipt[]>;
  write(receipts: DeletionReceipt[]): Promise<void>;
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function parseDeletionReceipts(value: unknown): DeletionReceipt[] {
  if (!Array.isArray(value) || value.length > 8) throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  const users = new Set<string>();
  for (const item of value) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).sort().join(",") !== "receipt,userId" ||
      typeof item.userId !== "string" ||
      !uuid.test(item.userId) ||
      users.has(item.userId) ||
      typeof item.receipt !== "string" ||
      !/^[a-f0-9]{64}$/.test(item.receipt)
    )
      throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
    users.add(item.userId);
  }
  return value.map((item) => ({ userId: item.userId, receipt: item.receipt }));
}
const same = (a: DeletionIdentity | null, b: DeletionIdentity | null) =>
  a?.userId === b?.userId && a?.generation === b?.generation;

/** Native orchestration. Receipt capabilities stay in SecureStore and never in UI state. */
export function createDeletionClient(options: {
  current(): DeletionIdentity | null;
  authorize(): Promise<DeletionAuthorization | null>;
  clear(identity: DeletionIdentity): Promise<void>;
  store: DeletionReceiptStore;
  newReceipt(): string;
  send(
    input: AccountDeletionRequest,
    authorization: DeletionAuthorization | null,
    receipt?: string,
  ): Promise<unknown>;
}) {
  let busy = false;
  let review: { identity: DeletionIdentity; policyVersion: string } | null = null;
  async function readStatus(): Promise<AccountDeletionResult> {
    const input = { action: "status" } as const;
    const identity = options.current();
    const receipts = parseDeletionReceipts(await options.store.read());
    if (!same(identity, options.current())) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const selected = identity
      ? receipts.find((record) => record.userId === identity.userId)
      : receipts.at(-1);
    if (!selected) return { phase: "none" };
    const result = AccountDeletionResultSchema.safeParse(
      await options.send(input, null, selected.receipt),
    );
    if (!same(identity, options.current())) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!result.success || result.data.phase === "none" || result.data.phase === "review")
      throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    if (result.data.phase === "completed") {
      if (identity?.userId === selected.userId) await options.clear(identity);
      await options.store.write(receipts.filter((record) => record.userId !== selected.userId));
      const current = options.current();
      if (current && !same(identity, current)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    }
    return result.data;
  }
  async function submit(
    input: Exclude<AccountDeletionRequest, { action: "status" }>,
  ): Promise<AccountDeletionResult> {
    const authorization = await options.authorize();
    if (!authorization || !same(authorization, options.current()))
      throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (input.action === "prepare") review = null;
    if (
      input.action === "request" &&
      (!review ||
        !same(review.identity, authorization) ||
        review.policyVersion !== input.policyVersion)
    )
      throw new Error("ACCOUNT_DELETION_REVIEW_REQUIRED");
    let receipt: string | undefined;
    if (input.action === "request") {
      const receipts = parseDeletionReceipts(await options.store.read());
      if (!same(authorization, options.current())) throw new Error("ACCOUNT_AUTH_REQUIRED");
      receipt = receipts.find((record) => record.userId === authorization.userId)?.receipt;
      if (!receipt) {
        if (receipts.length >= 8) throw new Error("ACCOUNT_DELETION_BUSY");
        receipt = options.newReceipt();
        await options.store.write(
          parseDeletionReceipts([...receipts, { userId: authorization.userId, receipt }]),
        );
        if (!same(authorization, options.current())) throw new Error("ACCOUNT_AUTH_REQUIRED");
      }
    }
    const result = AccountDeletionResultSchema.safeParse(
      await options.send(input, authorization, receipt),
    );
    if (!same(authorization, options.current())) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (
      !result.success ||
      (input.action === "prepare"
        ? result.data.phase !== "review"
        : !["requested", "processing", "completed"].includes(result.data.phase))
    )
      throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    if (result.data.phase === "review")
      review = {
        identity: { userId: authorization.userId, generation: authorization.generation },
        policyVersion: result.data.policy.version,
      };
    // A duplicate explicit request can find an already completed job. The status
    // action performs secure local cleanup using the same persisted receipt.
    return result.data;
  }
  return async (raw: AccountDeletionRequest): Promise<AccountDeletionResult> => {
    const parsed = AccountDeletionRequestSchema.safeParse(raw);
    if (!parsed.success) throw new Error("ACCOUNT_DELETION_REQUEST_INVALID");
    if (busy) throw new Error("ACCOUNT_DELETION_BUSY");
    busy = true;
    try {
      return await (parsed.data.action === "status" ? readStatus() : submit(parsed.data));
    } finally {
      busy = false;
    }
  };
}

const knownErrors = new Set([
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_DELETION_SETUP_REQUIRED",
  "ACCOUNT_DELETION_REQUEST_INVALID",
  "ACCOUNT_DELETION_ALREADY_REQUESTED",
  "ACCOUNT_DELETION_RECEIPT_INVALID",
  "ACCOUNT_DELETION_BUSY",
  "ACCOUNT_DELETION_RETRY_REQUIRED",
]);
export async function sendDeletionRequest(options: {
  config: { url: string; key: string };
  fetcher: (
    url: string,
    options: {
      method: "POST";
      headers: Record<string, string>;
      body: string;
      signal: AbortSignal;
      redirect: "error";
    },
  ) => Promise<Pick<Response, "ok" | "body">>;
  input: AccountDeletionRequest;
  authorization: DeletionAuthorization | null;
  receipt?: string;
}) {
  const { config, fetcher, input, authorization, receipt } = options;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.url))
    throw new Error("ACCOUNT_DELETION_SETUP_REQUIRED");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher(
      `${config.url}/functions/v1/amble-account-deletion${input.action === "status" ? "/receipt" : ""}`,
      {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          apikey: config.key,
          "Content-Type": "application/json",
          ...(input.action === "status"
            ? {
                "x-amble-deletion-receipt": receipt ?? "",
                // COMPAT(lyreWireNames): a pre-rename backend reads the old spelling; remove after 2027-05-16.
                "x-lyre-deletion-receipt": receipt ?? "",
              }
            : {
                Authorization: `Bearer ${authorization?.accessToken ?? ""}`,
                Accept: "application/json, application/vnd.lyre.deletion-policy-v2+json",
              }),
        },
        body: JSON.stringify(
          input.action === "status" ? {} : { ...input, ...(receipt ? { receipt } : {}) },
        ),
      },
    );
    reader = response.body?.getReader();
    if (!reader) throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    const result = await readResponseBody(reader);
    if (!response.ok) {
      const code = (result as { code?: unknown })?.code;
      throw new Error(
        typeof code === "string" && knownErrors.has(code)
          ? code
          : "ACCOUNT_DELETION_RETRY_REQUIRED",
      );
    }
    return result;
  } catch (error) {
    requestFailure(error);
  } finally {
    clearTimeout(timer);
    controller.abort();
    void reader?.cancel().catch(() => {});
  }
}

async function readResponseBody(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8192) throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function requestFailure(error: unknown): never {
  if (error instanceof Error && knownErrors.has(error.message)) throw error;
  throw new Error("ACCOUNT_DELETION_RETRY_REQUIRED");
}
