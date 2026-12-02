import { Buffer } from "buffer";
import { strToU8, zipSync } from "fflate";
import type { AttachmentMetadata } from "@/attachments/types";
import type { ReviewSnapshot, ReviewScreenshot } from "./model";

export const REVIEW_MAX_IMAGE_BYTES = 8_000_000;
export const REVIEW_MAX_TOTAL_BYTES = 24_000_000;
const MAX_IMAGE_BASE64_CHARS = Math.ceil(REVIEW_MAX_IMAGE_BYTES / 3) * 4;
const PNG_HEADER = [137, 80, 78, 71, 13, 10, 26, 10] as const;
const JPEG_HEADER = [255, 216, 255] as const;

interface EncodedImage {
  mime: string;
  base64: string;
}
interface ArchivedScreenshot {
  file: string;
  label: string;
  annotation?: string;
  capturedAt?: number;
}
type ReviewPacket = ReviewSnapshot & { notes: string; screenshots: ArchivedScreenshot[] };

function markdown(value: string) {
  return value.replace(/[\r\n]/g, " ").replace(/[\\`*_{}[\]<>#|]/g, "\\$&");
}

function checkMetadata(metadata: AttachmentMetadata, total: number) {
  const size = metadata.byteSize;
  if (
    !Number.isSafeInteger(size) ||
    !size ||
    size < 0 ||
    size > REVIEW_MAX_IMAGE_BYTES ||
    total + size > REVIEW_MAX_TOTAL_BYTES
  )
    throw new Error("REVIEW_IMAGE_LIMIT");
  if (metadata.mimeType !== "image/png" && metadata.mimeType !== "image/jpeg")
    throw new Error("REVIEW_IMAGE_FORMAT");
}

async function readStoredImage(
  metadata: AttachmentMetadata,
  total: number,
  readImage: (metadata: AttachmentMetadata) => Promise<string>,
): Promise<EncodedImage> {
  checkMetadata(metadata, total);
  return { mime: metadata.mimeType, base64: await readImage(metadata) };
}

function readInlineImage(dataUri: ReviewScreenshot["dataUri"]): EncodedImage {
  if (!dataUri || dataUri.length > MAX_IMAGE_BASE64_CHARS + 64)
    throw new Error("REVIEW_IMAGE_LIMIT");
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUri);
  if (!match) throw new Error("REVIEW_IMAGE_FORMAT");
  return { mime: match[1]!, base64: match[2]! };
}

function matchesHeader(bytes: Uint8Array, header: readonly number[]): boolean {
  return header.every((value, index) => bytes[index] === value);
}

function decodeImage(image: EncodedImage, total: number): Uint8Array {
  if (image.base64.length > MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64))
    throw new Error("REVIEW_IMAGE_LIMIT");
  const bytes = Uint8Array.from(Buffer.from(image.base64, "base64"));
  if (
    (image.mime === "image/png" && !matchesHeader(bytes, PNG_HEADER)) ||
    (image.mime === "image/jpeg" && !matchesHeader(bytes, JPEG_HEADER))
  )
    throw new Error("REVIEW_IMAGE_FORMAT");
  if (bytes.length > REVIEW_MAX_IMAGE_BYTES || total + bytes.length > REVIEW_MAX_TOTAL_BYTES)
    throw new Error("REVIEW_IMAGE_LIMIT");
  return bytes;
}

function screenshotRecord(image: ReviewScreenshot, file: string): ArchivedScreenshot {
  const record: ArchivedScreenshot = { file, label: image.label.slice(0, 300) };
  if (image.annotation) record.annotation = image.annotation.slice(0, 8000);
  if (image.capturedAt) record.capturedAt = image.capturedAt;
  return record;
}
export async function buildReviewArchive(input: {
  snapshot: ReviewSnapshot;
  notes: string;
  screenshots: readonly ReviewScreenshot[];
  readImage(metadata: AttachmentMetadata): Promise<string>;
  isActive(): boolean;
}): Promise<Uint8Array> {
  if (input.screenshots.length > 8 || input.notes.length > 8000) throw new Error("REVIEW_LIMIT");
  const files: Record<string, Uint8Array> = {};
  const screenshots: ArchivedScreenshot[] = [];
  let total = 0;
  for (const [index, image] of input.screenshots.entries()) {
    if (!input.isActive()) throw new Error("REVIEW_CANCELLED");
    const encoded = image.metadata
      ? await readStoredImage(image.metadata, total, input.readImage)
      : readInlineImage(image.dataUri);
    if (!input.isActive()) throw new Error("REVIEW_CANCELLED");
    const bytes = decodeImage(encoded, total);
    total += bytes.length;
    const file = `screenshots/${index + 1}.${encoded.mime === "image/png" ? "png" : "jpg"}`;
    files[file] = bytes;
    screenshots.push(screenshotRecord(image, file));
  }
  const packet = { ...input.snapshot, notes: input.notes, screenshots };
  files["review.json"] = strToU8(JSON.stringify(packet, null, 2));
  files["review.md"] = strToU8(reviewMarkdown(packet));
  if (!input.isActive()) throw new Error("REVIEW_CANCELLED");
  return zipSync(files, { level: 0 });
}

function reviewMarkdown(packet: ReviewPacket): string {
  const lines = [
    `# Review: ${markdown(packet.project)}`,
    `Computer: ${markdown(packet.computer)}`,
    `Captured: ${packet.capturedAt}`,
    `Branch: ${markdown(packet.branch ?? "Not reported")}`,
    "",
    packet.limits,
    "",
    "## Review notes",
    packet.notes || "No notes supplied.",
    "",
    "## Preview checks",
    ...packet.checks.map(
      (c) =>
        `- ${markdown(c.name)}: ${c.code}${c.httpStatus ? ` (HTTP ${c.httpStatus})` : ""}; ${markdown(c.lifecycle)}`,
    ),
    `Omitted checks: ${packet.omittedChecks}`,
    "",
    "## Project test evidence",
    ...(packet.testEvidence
      ? [
          `Command: ${packet.testEvidence.result.selection ? "project-local Playwright (selected file)" : "npm test"}; reporter: ${packet.testEvidence.result.reporter}`,
          ...(packet.testEvidence.result.selection
            ? [`Recorded check: ${markdown(packet.testEvidence.result.selection)}`]
            : []),
          `Outcome: ${packet.testEvidence.result.status}; exit: ${packet.testEvidence.result.exitCode ?? "unknown"}`,
          `Freshness: ${packet.testEvidence.freshness}; checked: ${packet.testEvidence.checkedAt ?? "unknown"}`,
          `Tested revision: ${packet.testEvidence.result.before?.revision ?? "unknown"}`,
          `Content identity: ${packet.testEvidence.result.before?.content ?? "unknown"}`,
          `Counts: ${packet.testEvidence.result.counts ? JSON.stringify(packet.testEvidence.result.counts) : "unknown"}`,
          ...packet.testEvidence.result.failures.map(
            (f) => `- ${markdown(f.label)}${f.file ? ` (${markdown(f.file)})` : ""}`,
          ),
        ]
      : ["No test result captured."]),
    "",
    "## Verification checklist",
    ...(packet.verificationChecklist?.length
      ? packet.verificationChecklist.flatMap((receipt) => [
          `- ${markdown(receipt.kind)}: ${markdown(receipt.scriptName)}; ${receipt.status}; exit ${receipt.exitCode ?? "unknown"}`,
          `  Source freshness: unknown (historical export); last checked ${receipt.checkedAt}`,
          `  Execution: ${receipt.executionId}; content: ${receipt.before?.content ?? "unknown"}`,
          `  Policy: ${receipt.policy.kind}; ${markdown(receipt.policy.ref ?? "worktree")}; commit ${receipt.policy.commit ?? "unknown"}; preset ${markdown(receipt.presetId)} v${receipt.presetVersion}`,
        ])
      : ["No checklist execution evidence captured."]),
    "Test/browser process completion does not establish test counts or a passing suite. Existing structured Tests evidence is separate.",
    "",
    "## Local preview console observations",
    "Observed errors only. Empty evidence does not verify app health; records and availability are historical as of capture.",
    ...(packet.previewErrors
      ? [
          `Captured: ${packet.previewErrors.capturedAt}`,
          ...packet.previewErrors.sources.flatMap((source) => [
            `### ${source.label}: ${source.availability}${source.reason ? `; ${source.reason}` : ""}`,
            ...source.observations.map(
              (item) =>
                `- ${item.observedAt}: ${markdown(item.message)}${item.line !== null ? `; line ${item.line}` : ""}; ${item.code}`,
            ),
            `Omitted observations for this preview: ${source.omittedObservations}; collector-dropped: ${source.dropped}`,
          ]),
          `Omitted previews: ${packet.previewErrors.omittedSources}; omitted observations: ${packet.previewErrors.omittedObservations}; collector-dropped: ${packet.previewErrors.dropped}`,
          ...(packet.previewErrors.sources.length
            ? []
            : ["Capture unavailable: no supported local project collector for this workspace."]),
        ]
      : ["Console evidence was not captured."]),
    "",
    "## Changed files",
    ...packet.files.map(
      (f) => `- ${markdown(f.path)}: +${f.additions} / -${f.deletions}; ${f.status}`,
    ),
    `Omitted files: ${packet.omittedFiles}`,
    "",
    "## Unavailable results",
    ...packet.unavailable.map((s) => `- ${s}`),
    "",
    "## Selected screenshots",
    ...packet.screenshots.map(
      (s) =>
        `- ${s.file}: ${markdown(s.label)}${s.annotation ? ` — ${markdown(s.annotation)}` : ""}`,
    ),
  ];
  return lines.join("\n");
}
