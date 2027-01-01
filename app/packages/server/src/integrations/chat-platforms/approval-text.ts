import type { ExtraTransportOptions } from "./extra-common.js";

/**
 * How one chat app gets the text of a request that is about to be approved: exactly as written,
 * or not approvable from there.
 */
export interface ApprovalText {
  /** False when the app would hide or change part of it. */
  shows?(detail: string): boolean;
  /** Wraps text so the app displays it literally. Absent when text is already sent as written. */
  literal?(text: string): string;
}

/** For apps that send and display text as written. */
const AS_WRITTEN: ApprovalText = {};

/** Markdown apps show a code block literally, up to the next run of three backticks. */
const CODE_BLOCK: ApprovalText = {
  shows: (detail) => !detail.includes("```"),
  literal: (text) => `\`\`\`\n${text}\n\`\`\``,
};

/**
 * For apps with markup and no code block to rely on: emphasis, spoilers, links, tags, entities and
 * line-start markers. An underscore inside a word, as in a file name, is left alone.
 */
const MARKUP =
  /[*~`|<>[\]\\]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|&#?\w+;|^\s*(?:#|>|[-+]\s|\d+[.)]\s)/mu;
const PLAIN_ONLY: ApprovalText = { shows: (detail) => !MARKUP.test(detail) };

export const DISCORD_APPROVAL_TEXT: ApprovalText = {
  // The adapter replaces emoji placeholders even inside a code block.
  shows: (detail) => CODE_BLOCK.shows!(detail) && !detail.includes("{{emoji:"),
  literal: CODE_BLOCK.literal!,
};

type Platform = ExtraTransportOptions["connection"]["platform"];

/** Every platform is listed, so a new one has to choose. */
export const APPROVAL_TEXT: Record<Platform, ApprovalText> = {
  // Plain text on the wire. Teams gets no approval cards, and Slack has its own surface.
  telegram: AS_WRITTEN,
  "microsoft-teams": AS_WRITTEN,
  matrix: AS_WRITTEN,
  email: AS_WRITTEN,
  // These four strip or cut text themselves; their transports pass their own rule.
  sms: AS_WRITTEN,
  line: AS_WRITTEN,
  irc: AS_WRITTEN,
  imessage: AS_WRITTEN,
  discord: DISCORD_APPROVAL_TEXT,
  "whatsapp-cloud": CODE_BLOCK,
  mattermost: CODE_BLOCK,
  zulip: CODE_BLOCK,
  rocketchat: CODE_BLOCK,
  webex: CODE_BLOCK,
  "nextcloud-talk": CODE_BLOCK,
  "google-chat": {
    // `<target|label>` shows only the label.
    shows: (detail) => CODE_BLOCK.shows!(detail) && !/<[^>\n]*\|/.test(detail),
    literal: CODE_BLOCK.literal!,
  },
  // Sent as markdown, which also runs single line breaks and repeated spaces together.
  dingtalk: { shows: (detail) => !MARKUP.test(detail) && !/[^\n]\n(?!\n)| {2}/.test(detail) },
  // Also markdown, held to the same rule.
  wecom: { shows: (detail) => !MARKUP.test(detail) && !/[^\n]\n(?!\n)| {2}/.test(detail) },
  qq: AS_WRITTEN,
  feishu: PLAIN_ONLY,
  "synology-chat": PLAIN_ONLY,
};
