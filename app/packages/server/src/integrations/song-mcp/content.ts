import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { SongConnectionContentResult } from "@getpaseo/protocol/song-connections";
import { redactBotsSecrets, botsJson } from "./validation.js";

/** Remote blocks are data. Links, images, audio and blobs never trigger another fetch. */
export function botsMcpContent(
  result: {
    content?: Array<{ type: string; text?: unknown }>;
    structuredContent?: unknown;
    isError?: boolean;
  },
  config: McpServerConfig,
): SongConnectionContentResult {
  const blocks = result.content ?? [];
  const parts = blocks.flatMap((part) =>
    part.type === "text" && typeof part.text === "string" ? [part.text] : [],
  );
  const kinds = [...new Set(blocks.map((part) => part.type))];
  let incomplete = blocks.some((part) => part.type !== "text");
  if (result.structuredContent !== undefined) {
    kinds.push("structured");
    try {
      parts.push(botsJson(result.structuredContent, 128 * 1024));
    } catch {
      incomplete = true;
    }
  }
  const safe = redactBotsSecrets(parts.join("\n"), config);
  const truncated = safe.length > 16000 || incomplete;
  incomplete ||= truncated || parts.length === 0;
  return {
    text: safe.slice(0, 16000),
    isError: result.isError === true,
    truncated,
    ...(incomplete ? { incomplete: true } : {}),
    ...(kinds.some((kind) => kind !== "text")
      ? { contentKinds: kinds.slice(0, 16).map((kind) => kind.slice(0, 80)) }
      : {}),
  };
}
