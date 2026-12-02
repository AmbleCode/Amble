import { diagnosticCodeFor } from "@/utils/diagnostic-codes";

/**
 * `refused`: the host answered before creating anything, so no invitation exists.
 * `unknown`: anything else (timeout, dropped connection, a host code that does not prove
 * nothing was created) may have created one and keeps blocking another invitation.
 */
export type ShareFailure =
  | { kind: "refused"; code: string; message: string }
  | { kind: "unknown"; code: string };

/**
 * Only the host's specific Web Access refusal is definite: it is raised before an invitation
 * is minted. The generic PREVIEW_ACCESS_UNAVAILABLE also covers capacity, a relay that is not
 * connected yet and unexpected errors, so it never claims Web Access is off.
 */
const WEB_ACCESS_OFF_CODE = "WEB_ACCESS_UNAVAILABLE";
const WEB_ACCESS_OFF_MESSAGE =
  "Web Access is off on the selected computer, so no invitation was created. Open its Settings > Permissions, turn on Web Access, then try again.";

const CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;

function errorTexts(error: unknown): string[] {
  const texts: string[] = [];
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    texts.push(error.code);
  }
  if (error instanceof Error) texts.push(error.message);
  return texts;
}

/**
 * A bare code, the host's "… (CODE)" suffix, or a code after Electron IPC's
 * "Error invoking remote method '…': Error: " prefix.
 */
function codeFrom(text: string): string | null {
  if (CODE_PATTERN.test(text)) return text;
  return (
    text.match(/\(([A-Z][A-Z0-9_]{2,63})\)\s*$/)?.[1] ??
    text.match(/(?:^|:\s)Error:\s*([A-Z][A-Z0-9_]{2,63})\s*$/)?.[1] ??
    null
  );
}

export function classifyShareFailure(error: unknown, appOnly: boolean): ShareFailure {
  const codes = errorTexts(error).map(codeFrom);
  const code = codes.find((candidate) => candidate !== null);
  if (appOnly && code === WEB_ACCESS_OFF_CODE) {
    return {
      kind: "refused",
      code: WEB_ACCESS_OFF_CODE,
      message: `${WEB_ACCESS_OFF_MESSAGE} (${WEB_ACCESS_OFF_CODE})`,
    };
  }
  return { kind: "unknown", code: code ? diagnosticCodeFor(code) : "PAIR_DEVICE_FAILED" };
}
