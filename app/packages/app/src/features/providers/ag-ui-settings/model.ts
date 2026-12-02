import {
  AG_UI_MAX_KEY,
  type AgUiProviderViewWire,
  type AgUiProvidersRequest,
} from "@getpaseo/protocol/ag-ui-providers";

/** Nothing is preselected: every field is empty and both confirmations are off. */
export interface AgUiDraft {
  name: string;
  url: string;
  framework: string;
  header: string;
  key: string;
  disclosure: boolean;
  privateNetwork: boolean;
}
export const emptyAgUiDraft: AgUiDraft = {
  name: "",
  url: "",
  framework: "",
  header: "",
  key: "",
  disclosure: false,
  privateNetwork: false,
};

/** Editing starts from what the host saved. The address and key are never sent back, so both start empty. */
export function draftFromView(view: AgUiProviderViewWire): AgUiDraft {
  return {
    ...emptyAgUiDraft,
    name: view.label,
    framework: view.frameworkLabel ?? "",
    header: view.header ?? "",
    privateNetwork: view.privateNetworkConfirmed,
  };
}

export type AgUiDraftError = "errName" | "errUrl" | "errDisclosure" | "errHeader" | "errKey";

const HEADER = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;
const PRINTABLE = /^[!-~]+$/;

export function isWebAddress(text: string): boolean {
  const value = text.trim();
  if (value.length === 0 || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname.length > 0 &&
      !url.username &&
      !url.password &&
      !url.hash
    );
  } catch {
    return false;
  }
}

/** The host and port a typed address names, for the disclosure sentence. Empty until it parses. */
export function hostOfAddress(text: string): string {
  try {
    return new URL(text.trim()).host;
  } catch {
    return "";
  }
}

/** The first problem a person can fix, or null. The host checks everything again. */
export function agUiDraftError(draft: AgUiDraft, editing: boolean): AgUiDraftError | null {
  if (draft.name.trim().length === 0 || draft.name.trim().length > 80) return "errName";
  const address = draft.url.trim();
  if (address.length === 0 ? !editing : !isWebAddress(address)) return "errUrl";
  if (address.length > 0 && !draft.disclosure) return "errDisclosure";
  if (draft.header.trim() && !HEADER.test(draft.header.trim())) return "errHeader";
  if (draft.key && (!PRINTABLE.test(draft.key) || draft.key.length > AG_UI_MAX_KEY))
    return "errKey";
  return null;
}

/**
 * The save request. A confirmation is sent only when it is on, or to take back one the host holds;
 * an unchecked box is never sent as "false" for something that was never confirmed.
 */
export function draftToSave(
  draft: AgUiDraft,
  id: string,
  original?: AgUiProviderViewWire,
): Extract<AgUiProvidersRequest, { action: "save" }> {
  const address = draft.url.trim();
  const framework = draft.framework.trim();
  const header = draft.header.trim();
  let privateNetwork: { confirmPrivateNetwork: boolean } | Record<string, never> = {};
  if (draft.privateNetwork) privateNetwork = { confirmPrivateNetwork: true };
  else if (original?.privateNetworkConfirmed) privateNetwork = { confirmPrivateNetwork: false };
  return {
    action: "save",
    id,
    label: draft.name.trim(),
    ...(address ? { url: address } : {}),
    ...(framework ? { frameworkLabel: framework } : {}),
    ...(header ? { header } : {}),
    ...(address && draft.disclosure ? { confirmDisclosure: true } : {}),
    ...privateNetwork,
  };
}

/** `ag-ui-<name>`: ASCII letters and digits of the name, made unique among the saved ids. */
export function providerIdFor(name: string, taken: readonly string[]): string {
  const slug =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "agent";
  let candidate = `ag-ui-${slug}`;
  for (let n = 2; taken.includes(candidate); n += 1) candidate = `ag-ui-${slug}-${n}`;
  return candidate;
}

export type AgUiFailure =
  | { kind: "unavailable" }
  | { kind: "denied" }
  | { kind: "error"; code: string | null };

/** Only a bare AGUI_* code is trusted; anything else is a generic error. */
export function classifyAgUiFailure(error: unknown): AgUiFailure {
  const message = error instanceof Error ? error.message : "";
  if (!/^AGUI_[A-Z_]+$/.test(message)) return { kind: "error", code: null };
  if (message === "AGUI_UNAVAILABLE") return { kind: "unavailable" };
  if (message === "AGUI_CONFIG_DENIED") return { kind: "denied" };
  return { kind: "error", code: message };
}

export const KNOWN_CODES = [
  "AGUI_UNAUTHORIZED",
  "AGUI_UNREACHABLE",
  "AGUI_TIMEOUT",
  "AGUI_PROTOCOL_ERROR",
  "AGUI_REDIRECT_REFUSED",
  "AGUI_ENDPOINT_BLOCKED",
  "AGUI_ENDPOINT_INVALID",
  "AGUI_DISCLOSURE_UNCONFIRMED",
  "AGUI_CREDENTIAL_MISSING",
  "AGUI_RESPONSE_TOO_LARGE",
  "AGUI_CONFIG_INVALID",
] as const;

/** The translation key for a diagnostic code, with one fallback so an unknown code is never blank. */
export function codeKey(code: string | null): string {
  return (KNOWN_CODES as readonly string[]).includes(code ?? "") ? `code_${code}` : "code_unknown";
}
