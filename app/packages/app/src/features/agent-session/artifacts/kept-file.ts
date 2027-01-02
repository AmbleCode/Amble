// Keeping an attachment with a note adapts Saved artifacts from
// Conduit/Services/ArtifactPins.swift (hermes-conduit, MIT). See legal/third-party-notices.txt.
import { ARTIFACT_NOTE_MAX } from "@getpaseo/protocol/artifacts";
import { sendArtifactsAction, type ArtifactsPorts } from "./client";

export type KeepSource = { uploadPath: string } | { bytes: Uint8Array };

export type Upload = (input: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}) => Promise<{ file: { path: string } | null; error: string | null }>;

export type KeepOutcome = { ok: true } | { ok: false; code: string; message?: string };

/** A copy already on the computer is named; anything else is uploaded there first. */
export async function keepFile(input: {
  ports: ArtifactsPorts;
  upload: Upload;
  load: () => Promise<KeepSource>;
  fileName: string;
  mimeType: string;
  note: string;
}): Promise<KeepOutcome> {
  const fileName = input.fileName.trim().slice(-255) || "file";
  const mimeType = input.mimeType || "application/octet-stream";
  let uploadPath: string;
  try {
    const source = await input.load();
    if ("uploadPath" in source) uploadPath = source.uploadPath;
    else {
      const uploaded = await input.upload({ fileName, mimeType, bytes: source.bytes });
      if (!uploaded.file) throw new Error(uploaded.error ?? "FILE_UPLOAD_FAILED");
      uploadPath = uploaded.file.path;
    }
  } catch {
    return { ok: false, code: "ARTIFACT_KEEP_UNREADABLE" };
  }
  const note = input.note.trim().slice(0, ARTIFACT_NOTE_MAX);
  const result = await sendArtifactsAction(input.ports, {
    op: "kept.add",
    uploadPath,
    fileName,
    mimeType,
    ...(note ? { note } : {}),
  });
  if (result?.kind === "kept") return { ok: true };
  return result?.kind === "error"
    ? { ok: false, code: result.code, message: result.message }
    : { ok: false, code: "ARTIFACT_KEEP_NO_REPLY" };
}
