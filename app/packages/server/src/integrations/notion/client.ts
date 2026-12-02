import { z } from "zod";
import { ContextReadError, readContextJson, type ReadContext } from "../context-reader/index.js";
import type { NotionPageLink } from "./links.js";

const PageSchema = z.object({
  object: z.literal("page"),
  id: z.string().uuid(),
  properties: z.record(
    z.string(),
    z.object({
      type: z.string(),
      title: z.array(z.object({ plain_text: z.string() })).optional(),
    }),
  ),
});
const MarkdownSchema = z.object({
  object: z.literal("page_markdown"),
  id: z.string().uuid(),
  markdown: z.string(),
  truncated: z.boolean(),
  unknown_block_ids: z.array(z.string().uuid()),
});

export async function fetchNotionContext(options: {
  token: string;
  link: NotionPageLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const read = async <T>(suffix: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Notion",
      url: `https://api.notion.com/v1/pages/${options.link.pageId}${suffix}`,
      authorization: `Bearer ${options.token}`,
      headers: { "Notion-Version": "2026-03-11" },
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError(
        "invalid_response",
        "Notion returned an unexpected page response.",
      );
    return parsed.data;
  };
  const page = await read("", PageSchema);
  if (page.id.toLowerCase() !== options.link.pageId) {
    throw new ContextReadError(
      "not_found",
      "Notion could not match that page. Copy its page link and try again.",
    );
  }
  const content = await read("/markdown", MarkdownSchema);
  if (content.id.toLowerCase() !== options.link.pageId) {
    throw new ContextReadError("invalid_response", "Notion returned content for a different page.");
  }
  const pageTitle =
    Object.values(page.properties)
      .find((property) => property.type === "title")
      ?.title?.map((part) => part.plain_text)
      .join("") || "Untitled page";
  const fullTitle = `Notion: ${pageTitle}`;
  const title = fullTitle.slice(0, 300);
  const header = `${title}\n\nPage content shared with the Notion connection. Block links resolve the whole page. Comments, database rows, linked pages, attachments and meeting transcripts are not fetched separately; unsupported or inaccessible blocks may appear as placeholders.\n\n`;
  const footer =
    "\n\n_Page content is incomplete or truncated. Open the page in Notion for omitted content._";
  const text = content.markdown || "[This page has no readable markdown content.]";
  const available = 40_000 - header.length - footer.length;
  const truncated =
    content.truncated ||
    content.unknown_block_ids.length > 0 ||
    /<unknown\b/u.test(content.markdown) ||
    fullTitle !== title ||
    text.length > available;
  return {
    title,
    markdown: header + text.slice(0, available) + (truncated ? footer : ""),
    messageCount: 1,
    truncated,
  };
}
