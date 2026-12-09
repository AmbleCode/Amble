import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  fetchText,
  limitItems,
  parseResponse,
  type GoogleExecuteContext,
  type GoogleService,
} from "./shared.js";

const DRIVE_API = "https://www.googleapis.com/drive/v3/files";
const DRIVE_FIELDS = "files(id,name,mimeType,modifiedTime,webViewLink)";
const FILE_FIELDS = "id,name,mimeType,modifiedTime,webViewLink";

/** Google-native files can be exported as text; binaries are never downloaded. */
const EXPORTABLE_MIME_TYPES = new Set([
  "application/vnd.google-apps.document",
  "application/vnd.google-apps.spreadsheet",
  "application/vnd.google-apps.presentation",
]);

const ListFilesParamsSchema = z.strictObject({
  query: z.string().min(1).max(512).optional(),
  maxResults: z.number().int().min(1).max(CONTENT_MAX_ITEMS).optional(),
});

const GetFileParamsSchema = z.strictObject({
  fileId: z.string().min(1).max(256),
});

const DriveFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  mimeType: z.string().optional(),
  modifiedTime: z.string().optional(),
  webViewLink: z.string().optional(),
});

const DriveFileListSchema = z.object({
  files: z.array(DriveFileSchema).optional(),
});

type DriveFile = z.infer<typeof DriveFileSchema>;

function renderFile(file: DriveFile): string {
  const lines = [
    `Name: ${file.name ?? "(untitled)"}`,
    `ID: ${file.id}`,
    `Type: ${file.mimeType ?? "(unknown)"}`,
    `Modified: ${file.modifiedTime ?? "(unknown)"}`,
  ];
  if (file.webViewLink) lines.push(`Link: ${file.webViewLink}`);
  return lines.join("\n");
}

async function listFiles(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = ListFilesParamsSchema.parse(context.params);
  const limit = Math.min(params.maxResults ?? CONTENT_MAX_ITEMS, CONTENT_MAX_ITEMS);
  const query = new URLSearchParams({ pageSize: String(limit), fields: DRIVE_FIELDS });
  if (params.query) query.set("q", params.query);
  const listed = parseResponse(
    DriveFileListSchema,
    await fetchJson(
      context.fetchImpl,
      `${DRIVE_API}?${query.toString()}`,
      context.accessToken,
      context.signal,
    ),
  );
  const files = limitItems(listed.files ?? []).slice(0, limit);
  return textOutcome({
    providerId: "google-drive",
    operation: "list_files",
    title: "Drive files",
    text:
      files.length === 0
        ? "No files matched that listing."
        : files.map((file) => renderFile(file)).join("\n\n"),
  });
}

async function getFile(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = GetFileParamsSchema.parse(context.params);
  const fileId = encodeURIComponent(params.fileId);
  const file = parseResponse(
    DriveFileSchema,
    await fetchJson(
      context.fetchImpl,
      `${DRIVE_API}/${fileId}?fields=${FILE_FIELDS}`,
      context.accessToken,
      context.signal,
    ),
  );
  const metadata = renderFile(file);
  if (!file.mimeType || !EXPORTABLE_MIME_TYPES.has(file.mimeType)) {
    return textOutcome({
      providerId: "google-drive",
      operation: "get_file",
      title: file.name ?? "Drive file",
      text: `${metadata}\n\nThis file type is not exported as text. Metadata only.`,
    });
  }
  const exported = await fetchText(
    context.fetchImpl,
    `${DRIVE_API}/${fileId}/export?mimeType=text/plain`,
    context.accessToken,
    context.signal,
  );
  return textOutcome({
    providerId: "google-drive",
    operation: "get_file",
    title: file.name ?? "Drive file",
    text: `${metadata}\n\n---\n\n${exported.length > 0 ? exported : "(no readable text)"}`,
  });
}

export const DRIVE_SERVICE: GoogleService = {
  providerId: "google-drive",
  operations: {
    list_files: { schema: ListFilesParamsSchema, execute: listFiles },
    get_file: { schema: GetFileParamsSchema, execute: getFile },
  },
};
