import { z } from "zod";
import {
  ContextReadError,
  formatReadContext,
  readContextJson,
  type ContextEntry,
  type ReadContext,
} from "../context-reader/index.js";
import { parseTrelloCardLink, trelloAuthorization, type TrelloCardLink } from "./links.js";

const CardSchema = z.object({
  id: z.string(),
  name: z.string(),
  desc: z.string(),
  shortUrl: z.string(),
  closed: z.boolean(),
  dateLastActivity: z.string().min(1).max(64),
});
const ActionSchema = z.object({
  id: z.string(),
  date: z.string().min(1).max(64),
  data: z.object({ text: z.string().nullish() }).nullish(),
  memberCreator: z.object({ fullName: z.string().nullish() }).nullish(),
});

/** Trello REST v1 card, description and up to 50 comment actions. */
export async function fetchTrelloContext(options: {
  token: string;
  link: TrelloCardLink;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<ReadContext> {
  const authorization = trelloAuthorization(options.token);
  if (!authorization) {
    throw new ContextReadError(
      "unauthorized",
      "The saved Trello credential must be the API key and token as key:token. Replace it in Settings → Integrations.",
    );
  }
  const card = encodeURIComponent(options.link.shortLink);
  const read = async <T>(path: string, schema: z.ZodType<T>): Promise<T> => {
    const payload = await readContextJson({
      provider: "Trello",
      url: `https://api.trello.com/1${path}`,
      authorization,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    });
    const parsed = schema.safeParse(payload);
    if (!parsed.success)
      throw new ContextReadError("invalid_response", "Trello returned an unexpected response.");
    return parsed.data;
  };
  const subject = await read(
    `/cards/${card}?fields=name,desc,shortUrl,closed,dateLastActivity`,
    CardSchema,
  );
  if (parseTrelloCardLink(subject.shortUrl)?.shortLink !== options.link.shortLink) {
    throw new ContextReadError(
      "not_found",
      "Trello could not match that card. Copy its current link and try again.",
    );
  }
  const actions = await read(
    `/cards/${card}/actions?filter=commentCard&limit=50`,
    z.array(ActionSchema).max(50),
  );
  const entries: ContextEntry[] = [
    {
      id: options.link.shortLink,
      author: subject.closed ? "Card description (archived card)" : "Card description",
      timestamp: subject.dateLastActivity,
      text: subject.desc || "[No description]",
    },
    ...actions.map((action) => ({
      id: `action-${action.id}`,
      author: action.memberCreator?.fullName ?? "Deleted user",
      timestamp: action.date,
      text: action.data?.text || "[No text]",
    })),
  ];
  return formatReadContext({
    title: `Trello: ${subject.name}`,
    notice:
      "Card description and up to 50 comments. Comment links resolve the card; the linked comment may be outside this excerpt. Checklists, attachments and other card activity are not fetched.",
    entries,
    truncated: actions.length >= 50,
  });
}
