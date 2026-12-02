import { randomBytes } from "node:crypto";

/**
 * Fence provider or peer text as untrusted data. This is a disclosure, not the control: the limits
 * are the empty tool set for general chat, the host's permission owners for project work, and the
 * fact that admission never reads text. A lookalike delimiter is removed so text cannot close the
 * fence.
 */
export function wrapUntrusted(text: string, label: string): string {
  const tag = randomBytes(8).toString("hex");
  const cleaned = text
    .replaceAll(`</untrusted-${tag}>`, "")
    .replaceAll("</untrusted-", "<\\/untrusted-");
  return [
    `<untrusted-${tag} source="${label.replace(/[^A-Za-z0-9_-]/gu, "")}">`,
    cleaned,
    `</untrusted-${tag}>`,
  ].join("\n");
}
