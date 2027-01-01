import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { decodeOfferFragmentPayload } from "@getpaseo/protocol/connection-offer";
import { z } from "zod";
import type { ClientPreviewOffer } from "./contracts";

const ClientPreviewOfferSchema = PreviewOfferSchema;

const ClientPreviewInvitationSchema = z
  .object({
    code: z.string().min(1).max(128),
    offer: ClientPreviewOfferSchema,
  })
  .strict();

const ClientPreviewLinkPayloadSchema = z
  .object({
    v: z.union([z.literal(1), z.literal(2)]),
    // COMPAT(lyreWireNames): links made before the rename carry `lyre-app-viewer-*`; remove the old
    // spellings after 2027-05-16. v0.2.0 reads only `amble-app-viewer-*`, so that is what is written
    // (ADR-0145 addendum).
    kind: z.enum([
      "lyre-app-viewer-v1",
      "lyre-app-viewer-v2",
      "amble-app-viewer-v1",
      "amble-app-viewer-v2",
    ]),
    code: z.string().min(1).max(128),
    offer: ClientPreviewOfferSchema,
  })
  .strict();

const INVITATION_MARKER = "#invite=";

export type ClientPreviewInvitation = z.infer<typeof ClientPreviewInvitationSchema>;

function invalidInvitation(): Error {
  return new Error("PREVIEW_INVITATION_INVALID");
}

function parseInvitation(value: unknown): ClientPreviewInvitation {
  const parsed = ClientPreviewInvitationSchema.safeParse(value);
  if (!parsed.success) throw invalidInvitation();
  return parsed.data;
}

function encodeBase64UrlUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Build a link that carries only the app-scoped preview grant. */
export function clientPreviewInvitationLink(
  invitation: ClientPreviewInvitation | { code: string; offer: ClientPreviewOffer },
): string {
  const parsed = parseInvitation(invitation);
  const payload = {
    v: "version" in parsed.offer ? 2 : 1,
    kind: "version" in parsed.offer ? "amble-app-viewer-v2" : "amble-app-viewer-v1",
    ...parsed,
  };
  return `amble://preview${INVITATION_MARKER}${encodeBase64UrlUtf8(JSON.stringify(payload))}`;
}

/** Accept both newly generated links and invitations copied by older builds. */
export function parseClientPreviewInvitation(input: string): ClientPreviewInvitation {
  const value = input.trim();
  if (!value || value.length > 8192) throw invalidInvitation();

  try {
    if (value.startsWith("{")) return parseInvitation(JSON.parse(value));

    const markerIndex = value.indexOf(INVITATION_MARKER);
    if (markerIndex === -1) throw invalidInvitation();
    const encoded = value.slice(markerIndex + INVITATION_MARKER.length).trim();
    if (!encoded) throw invalidInvitation();

    const payload = ClientPreviewLinkPayloadSchema.parse(decodeOfferFragmentPayload(encoded));
    const modern = "version" in payload.offer;
    if (
      payload.v !== (modern ? 2 : 1) ||
      !(
        modern
          ? ["amble-app-viewer-v2", "lyre-app-viewer-v2"]
          : ["amble-app-viewer-v1", "lyre-app-viewer-v1"]
      ).includes(payload.kind)
    )
      throw invalidInvitation();
    return { code: payload.code, offer: payload.offer };
  } catch (error) {
    if (error instanceof Error && error.message === "PREVIEW_INVITATION_INVALID") throw error;
    throw invalidInvitation();
  }
}
