// Keeping a picture with a note adapts Saved artifacts from
// Conduit/Services/ArtifactPins.swift (hermes-conduit, MIT). See legal/third-party-notices.txt.
import { ARTIFACT_NOTE_MAX, ARTIFACT_TITLE_MAX } from "@getpaseo/protocol/artifacts";
import { sendArtifactsAction, type ArtifactsPorts } from "./client";

/** A copy is made smaller than this, so pictures leave room in the shared artifact store. */
export const KEPT_PICTURE_MAX_BYTES = 1024 * 1024;

export interface Picture {
  data: string;
  mimeType: string;
}

const PICTURE_DATA_URL = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

/** The picture a kept item or a `data:` address holds, or null for anything else. */
export function parsePictureDataUrl(value: string): Picture | null {
  const match = PICTURE_DATA_URL.exec(value);
  return match ? { mimeType: match[1]!, data: match[2]! } : null;
}

export type KeepOutcome = { ok: true } | { ok: false; code: string; message?: string };

export async function keepPicture(input: {
  ports: ArtifactsPorts;
  read: () => Promise<Picture>;
  shrink: (picture: Picture, maxBytes: number) => Promise<Picture>;
  title: string;
  note: string;
}): Promise<KeepOutcome> {
  let picture: Picture;
  try {
    picture = await input.shrink(await input.read(), KEPT_PICTURE_MAX_BYTES);
  } catch {
    return { ok: false, code: "ARTIFACT_KEEP_UNREADABLE" };
  }
  const note = input.note.trim().slice(0, ARTIFACT_NOTE_MAX);
  const result = await sendArtifactsAction(input.ports, {
    op: "publish",
    kind: "image",
    title: input.title.trim().slice(0, ARTIFACT_TITLE_MAX),
    content: `data:${picture.mimeType};base64,${picture.data}`,
    ...(note ? { note } : {}),
  });
  if (result?.kind === "published") return { ok: true };
  // The host's own sentence says what to do, for example when the store is full.
  return result?.kind === "error"
    ? { ok: false, code: result.code, message: result.message }
    : { ok: false, code: "ARTIFACT_KEEP_NO_REPLY" };
}
