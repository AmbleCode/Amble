import type { Document } from "./actions";

export interface ReadMessage {
  key: string;
  author: string;
  timestamp: string | null;
  body: string;
}

const threadFooter = "_The thread was truncated to fit the context limit._";
const readerFooter = "_Context was truncated to fit the read limit._";

/** Display-only projection of the existing host formats. Never use it as stored/copy content. */
export function messageContent(document: Document): {
  messages: ReadMessage[] | null;
  context: string;
  footer: string;
} {
  const fallback = { messages: null, context: "", footer: "" };
  if (document.provider === "notion") return fallback;
  const raw = document.markdown;
  const thread = document.provider === "slack" || document.provider === "microsoft-teams";
  const context = readerContext(document, thread);
  if (context === null) return fallback;
  const footerText = thread ? threadFooter : readerFooter;
  const suffix = `\n\n${footerText}`;
  const footer = document.truncated && raw.endsWith(suffix) ? footerText : "";
  // A partial excerpt without its host footer may have been clipped by the public read bound.
  if (document.truncated && !footer) return fallback;
  const content = raw.slice(context.length, footer ? -suffix.length : undefined);
  const messages = readBlocks(content, thread, footerText, document.messageCount);
  if (!messages) return fallback;
  return { messages, context: context.slice(0, -2), footer };
}

function readerContext(document: Document, thread: boolean): string | null {
  const raw = document.markdown;
  if (thread) {
    const label =
      document.provider === "slack"
        ? /^Slack thread in channel [^\r\n]+ \((\d+) messages?\)\n\n/u
        : /^Microsoft Teams (?:channel|chat) thread \((\d+) messages?\)\n\n/u;
    const match = label.exec(raw);
    if (!match || Number(match[1]) !== document.messageCount) return null;
    return match[0];
  } else {
    const prefix = `${document.title}\n\n`;
    if (!raw.startsWith(prefix)) return null;
    const end = raw.indexOf("\n\n", prefix.length);
    if (end < 0) return null;
    const notice = raw.slice(prefix.length, end);
    // The common formatter has one notice paragraph before counted entry blocks.
    // Copy edits in the host must not make otherwise valid messages disappear.
    if (!notice || /[\r\n]/u.test(notice)) return null;
    return raw.slice(0, end + 2);
  }
}

function readBlocks(
  content: string,
  thread: boolean,
  footerText: string,
  count: number,
): ReadMessage[] | null {
  const header = thread
    ? /^\*\*([^*\r\n]+)\*\*(?: \(([^()\r\n]+)\))?:$/u
    : /^\*\*([^*\r\n]+)\*\* \(([^()\r\n]*)\) \[([^\]\r\n[]+)\]:$/u;
  const lines = content.split("\n");
  const messages: ReadMessage[] = [];
  let current: ReadMessage | null = null;
  let body: string[] = [];
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const match = header.exec(line);
    if (match) {
      if (fenced || (i > 0 && lines[i - 1] !== "")) return null;
      if (current) {
        body.pop(); // The formatter adds one blank line between blocks.
        current.body = body.join("\n");
        messages.push(current);
      }
      current = {
        key: `message-${messages.length}`,
        author: match[1]!,
        timestamp: match[2] || null,
        body: "",
      };
      body = [];
    } else {
      // Header-like source lines cannot be reliably distinguished from damaged host headers.
      if (
        !current ||
        /^\s*(?:>\s*)?\*\*(?:[^*]*$|.*\*\*.*:|.*\*\* \()/u.test(line) ||
        line.includes(footerText)
      )
        return null;
      if (/^\s*(?:```|~~~)/u.test(line)) fenced = !fenced;
      body.push(line);
    }
  }
  if (!current || messages.length + 1 !== count || fenced) return null;
  current.body = body.join("\n");
  messages.push(current);
  return messages;
}
