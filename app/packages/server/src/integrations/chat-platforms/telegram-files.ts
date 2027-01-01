/**
 * Photos and files a Telegram sender attached. Portions Copyright (c) 2026 enyonee (MIT): a photo
 * becomes an image and any other document a file, as in `server/attachments.ts` of
 * enyonee/paseo-telegram. The TypeScript is original.
 *
 * Call only after the sender passed access control. The download address is built from the fixed
 * Bot API host and the path Telegram returns for the file id; it carries the bot token, so it is
 * never logged or put in an error.
 */
import type {
  ChannelInboundFile,
  ChannelInboundImage,
} from "../../features/chat-agents/channel-agent/index.js";
import { INBOUND_IMAGE_MAX_BYTES, fetchInboundBytes, sniffImage } from "./inbound-image.js";
import type { TelegramCall } from "./telegram-prompts.js";

export const TELEGRAM_FILE_MAX_BYTES = 8 * 1_048_576;
const MAX_ATTACHMENTS = 3;
const HOST = "api.telegram.org";
export const TELEGRAM_UNREADABLE_NOTICE =
  "I could not receive that. Photos, and files up to 8 MB, work here; voice and video do not.";

export interface TelegramAttachment {
  type: string;
  name?: string;
  mimeType?: string;
  size?: number;
  fetchMetadata?: Record<string, string>;
}
export interface TelegramInbound {
  images: ChannelInboundImage[];
  files: ChannelInboundFile[];
  /** At least one attachment was left out (voice, video, too large, too many or unfetchable). */
  skipped: boolean;
}

const safeName = (value: string | undefined) =>
  Array.from(value ?? "")
    .map((char) => (/[\p{L}\p{N} ._()-]/u.test(char) ? char : "_"))
    .join("")
    .replace(/^\.+/u, "")
    .slice(-120) || "file";

export async function receiveTelegramAttachments(input: {
  attachments: readonly TelegramAttachment[];
  token: string;
  call: TelegramCall;
  fetch: typeof fetch;
  signal: AbortSignal;
}): Promise<TelegramInbound> {
  const result: TelegramInbound = { images: [], files: [], skipped: false };
  result.skipped = input.attachments.length > MAX_ATTACHMENTS;
  for (const attachment of input.attachments.slice(0, MAX_ATTACHMENTS)) {
    const fileId = attachment.fetchMetadata?.fileId;
    const bytes =
      fileId &&
      (attachment.type === "image" || attachment.type === "file") &&
      !((attachment.size ?? 0) > TELEGRAM_FILE_MAX_BYTES)
        ? await download(fileId, input)
        : undefined;
    if (!bytes) {
      result.skipped = true;
      continue;
    }
    const image = bytes.length <= INBOUND_IMAGE_MAX_BYTES ? sniffImage(bytes) : undefined;
    const data = Buffer.from(bytes).toString("base64");
    if (image) result.images.push({ mimeType: image, data });
    else
      result.files.push({
        name: safeName(attachment.name),
        mimeType: (attachment.mimeType ?? "application/octet-stream").slice(0, 128),
        data,
      });
  }
  return result;
}

async function download(
  fileId: string,
  input: { token: string; call: TelegramCall; fetch: typeof fetch; signal: AbortSignal },
): Promise<Uint8Array | undefined> {
  const file = (await input.call("getFile", { file_id: fileId }).catch(() => undefined)) as
    | { file_path?: unknown }
    | undefined;
  const filePath = file?.file_path;
  if (typeof filePath !== "string" || !/^[\w./-]+$/u.test(filePath) || filePath.includes(".."))
    return undefined;
  return fetchInboundBytes({
    fetchImpl: input.fetch,
    url: `https://${HOST}/file/bot${input.token}/${filePath}`,
    host: HOST,
    headers: {},
    signal: input.signal,
    maxBytes: TELEGRAM_FILE_MAX_BYTES,
  });
}
