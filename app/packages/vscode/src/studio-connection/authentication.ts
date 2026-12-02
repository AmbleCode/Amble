import { WSHelloMessageSchema, type WSHelloMessage } from "@getpaseo/protocol/messages";
import type { StudioBridgeDependencies, SelectedStudioConnection } from "./bridge";
import { bridgeError } from "./wire";

export function isStudioHello(
  data: string | Uint8Array | ArrayBuffer,
  isBinary: unknown,
  waiting: boolean,
): boolean {
  if (typeof data !== "string" || isBinary) return false;
  try {
    const parsed: unknown = JSON.parse(data);
    return !!parsed && typeof parsed === "object" && "type" in parsed && parsed.type === "hello";
  } catch {
    if (waiting) throw bridgeError("AMBLE_STUDIO_INVALID_HELLO");
    return false;
  }
}
export function validateStudioHello(data: string | Uint8Array | ArrayBuffer): WSHelloMessage {
  const frame = JSON.parse(data as string) as Record<string, unknown>;
  if (
    "auth" in frame ||
    Object.keys(frame).some(
      (key) =>
        ![
          "type",
          "clientId",
          "clientType",
          "protocolVersion",
          "capabilities",
          "appVersion",
        ].includes(key),
    )
  )
    throw bridgeError("AMBLE_STUDIO_WEBVIEW_AUTH_DENIED");
  const parsed = WSHelloMessageSchema.safeParse(frame);
  if (!parsed.success || frame.protocolVersion !== 1)
    throw bridgeError("AMBLE_STUDIO_INVALID_HELLO");
  return parsed.data;
}
/** Read private auth only after hello validation; fences are checked after the asynchronous read. */
export async function authenticateStudioHello(input: {
  hello: WSHelloMessage;
  deps: StudioBridgeDependencies;
  selected: Exclude<SelectedStudioConnection, { kind: "paired" }>;
  isCurrent(): boolean;
  installSecret(secret: string): void;
}): Promise<string | undefined> {
  const { selected, deps } = input;
  let secret: string | undefined;
  if (selected.kind === "local") secret = await deps.readLocalProof(selected);
  else secret = await deps.readPassword?.(selected);
  if (!input.isCurrent()) return;
  if (!deps.isTrusted()) throw bridgeError("AMBLE_STUDIO_WORKSPACE_UNTRUSTED");
  if (!secret)
    throw bridgeError(
      selected.kind === "local"
        ? "AMBLE_LOCAL_OWNER_UNAVAILABLE"
        : "AMBLE_STUDIO_PASSWORD_UNAVAILABLE",
    );
  input.installSecret(secret);
  const auth =
    selected.kind === "local"
      ? { kind: "localCredential", token: secret }
      : { kind: "password", password: secret };
  return JSON.stringify({ ...input.hello, auth });
}
const SEND_FAILURES = new Set([
  "AMBLE_STUDIO_INVALID_FRAME",
  "AMBLE_STUDIO_WORKSPACE_UNTRUSTED",
  "AMBLE_STUDIO_HELLO_PENDING",
  "AMBLE_STUDIO_HELLO_REQUIRED",
  "AMBLE_STUDIO_WEBVIEW_AUTH_DENIED",
  "AMBLE_STUDIO_INVALID_HELLO",
  "AMBLE_STUDIO_HELLO_REPLAY",
  "AMBLE_LOCAL_OWNER_UNAVAILABLE",
  "AMBLE_STUDIO_PASSWORD_UNAVAILABLE",
]);
export function studioSendFailureCode(error: unknown): string {
  return error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    SEND_FAILURES.has(error.code)
    ? error.code
    : "AMBLE_STUDIO_SEND_FAILED";
}
