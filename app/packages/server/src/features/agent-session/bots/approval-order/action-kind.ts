/**
 * What kind of action is being asked about, from host-known fields only.
 *
 * The connection half:
 * the action is the tool name's first verb, recognized by what the action is called and never by
 * what it carries. The computer half classifies a browser action from the host's action verb, the
 * target URL host and the accessible name of the element the snapshot named.
 * Portions (the initialism rule in `actionWords`) Copyright (c) 2026 CopilotKit
 * (MIT; see legal/third-party-notices.txt).
 *
 * Untrusted text (a tool name a hostile MCP server chose, a page's element label) can only **raise**
 * a kind towards asking. It can never lower a kind, remove an ask, or turn `other` into safe:
 * `alwaysAsks` is a lower bound and every decision in `precedence.ts` treats `other` as "not
 * classified", never as "allowed".
 *
 * Inputs are host-known only. Never tool arguments, page text beyond the accessible name the host
 * snapshot already captured, results, or model text.
 */
export const BOTS_ACTION_KINDS = [
  "pay",
  "delete",
  "send",
  "share",
  "post",
  "credential_change",
  "other",
] as const;
export type BotsActionKind = (typeof BOTS_ACTION_KINDS)[number];

/** The answers a held action may be given. `deny` is a decision, not a stored answer. */
export type BotsApprovalAnswer = "once" | "conversation" | "always";

/** Kinds that never get a standing answer and never skip the Owner, whatever any rule says. */
const NEVER_STANDING: ReadonlySet<BotsActionKind> = new Set(["pay", "credential_change", "share"]);
/** The only kinds an Owner may allow for a conversation or always. `other` is not one of them. */
const STANDING_ALLOWED: ReadonlySet<BotsActionKind> = new Set(["delete", "send", "post"]);

/**
 * The always-ask kinds (owner decision 2026-11-25). They always
 * reach the Owner; no default rule, per-tool setting or reviewer can run them silently.
 */
const ALWAYS_ASK: ReadonlySet<BotsActionKind> = new Set(["pay", "delete", "send", "share", "post"]);

export const alwaysAsks = (kind: BotsActionKind) => ALWAYS_ASK.has(kind);
export const neverStanding = (kind: BotsActionKind) => NEVER_STANDING.has(kind);
export const standingAllowed = (kind: BotsActionKind) => STANDING_ALLOWED.has(kind);

/** The answers a card may offer for a held action of this kind (the host enforces the same rule). */
export function offeredAnswers(
  kind: BotsActionKind,
  standingAvailable: boolean,
): readonly BotsApprovalAnswer[] {
  return standingAvailable && standingAllowed(kind) ? ["once", "conversation", "always"] : ["once"];
}

const VERB_KINDS: Readonly<Record<string, BotsActionKind>> = {
  // Delete: delete, trash, destroy, erase, purge, wipe, discard; remove and archive as the action
  // (some apps call their delete that; unarchive is not archiving).
  delete: "delete",
  trash: "delete",
  destroy: "delete",
  erase: "delete",
  purge: "delete",
  wipe: "delete",
  discard: "delete",
  remove: "delete",
  archive: "delete",
  // Send: send, reply, forward, respond, notify, broadcast, invite, comment.
  send: "send",
  reply: "send",
  forward: "send",
  respond: "send",
  notify: "send",
  broadcast: "send",
  invite: "send",
  comment: "send",
  // Post or publish.
  post: "post",
  publish: "post",
  tweet: "post",
  repost: "post",
  // Pay, buy or move money.
  pay: "pay",
  buy: "pay",
  purchase: "pay",
  checkout: "pay",
  refund: "pay",
  transfer: "pay",
  withdraw: "pay",
  charge: "pay",
  // Share.
  share: "share",
  // Credentials.
  rotate: "credential_change",
};

/** Verbs that ask nothing on their own: reading, finding, marking, liking, cancelling. */
const PLAIN_VERBS = new Set([
  "get",
  "list",
  "read",
  "fetch",
  "find",
  "search",
  "query",
  "lookup",
  "retrieve",
  "check",
  "view",
  "show",
  "describe",
  "mark",
  "like",
  "unlike",
  "bookmark",
  "cancel",
  "label",
  "tag",
  "pin",
  "star",
  "rename",
  "move",
  "copy",
  "open",
  "close",
  "pause",
  "resume",
  "enable",
  "disable",
  "unarchive",
  "undelete",
  "restore",
]);
/**
 * Verbs that change or make a thing; what they ask depends on the thing they name:
 * "create post" posts, "create payout" pays, "update permissions" shares, "create draft" asks nothing.
 */
const CHANGE_VERBS = new Set([
  "create",
  "add",
  "new",
  "place",
  "submit",
  "run",
  "schedule",
  "grant",
  "update",
  "set",
  "change",
  "modify",
  "edit",
  "upgrade",
  "downgrade",
  "make",
  "start",
]);
const OBJECT_KINDS: Readonly<Record<string, BotsActionKind>> = {
  post: "post",
  tweet: "post",
  thread: "post",
  message: "send",
  email: "send",
  reply: "send",
  payout: "pay",
  payment: "pay",
  transfer: "pay",
  charge: "pay",
  order: "pay",
  purchase: "pay",
  payroll: "pay",
  subscription: "pay",
  refund: "pay",
  withdrawal: "pay",
  plan: "pay",
  permission: "share",
  permissions: "share",
  collaborator: "share",
  collaborators: "share",
  access: "share",
  sharing: "share",
  password: "credential_change",
  passphrase: "credential_change",
  passphrases: "credential_change",
  credential: "credential_change",
  credentials: "credential_change",
  token: "credential_change",
  secret: "credential_change",
  "2fa": "credential_change",
  mfa: "credential_change",
};
/** "remove collaborator" removes a person's access: sharing, not deleting. */
const SHARING_OBJECTS = new Set(["collaborator", "collaborators", "permission", "permissions"]);

/**
 * Splits `GMAIL_SEND_EMAIL`, `send-email`, `sendEmail` and `send.email` into lower case words. An
 * initialism ends where the next capitalised word starts, so `listURLDelete` keeps its `delete`;
 * a lone `s` after it is its plural (`listAPIs`).
 */
export function actionWords(toolName: string): string[] {
  return toolName
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)(?![A-Z]s(?![a-z]))([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/** Verbs that only look something up. */
const READ_VERBS = new Set([
  "get",
  "list",
  "read",
  "fetch",
  "find",
  "search",
  "query",
  "lookup",
  "retrieve",
  "view",
  "show",
  "describe",
  "count",
  "check",
]);
/** Verbs that change something and are not in the tables above. */
const WRITE_VERBS = new Set([
  "accept",
  "apply",
  "approve",
  "assign",
  "clear",
  "exec",
  "execute",
  "generate",
  "import",
  "insert",
  "install",
  "kill",
  "merge",
  "patch",
  "put",
  "reject",
  "reset",
  "stop",
  "sync",
  "trigger",
  "unassign",
  "upload",
  "upsert",
  "write",
]);

/**
 * True when a tool's name reads as a read and no word in it reads as a change. Used where the host
 * would run an operation unattended (ADR-0349). A name never grants that by itself, and an unknown
 * name is refused.
 */
export function isBotsReadActionName(toolName: string): boolean {
  const words = actionWords(toolName);
  return (
    words.some((word) => READ_VERBS.has(word)) &&
    !words.some(
      (word) =>
        Object.hasOwn(VERB_KINDS, word) ||
        CHANGE_VERBS.has(word) ||
        WRITE_VERBS.has(word) ||
        (PLAIN_VERBS.has(word) && !READ_VERBS.has(word)),
    )
  );
}

function objectKind(parts: readonly string[]): BotsActionKind {
  for (const word of parts) {
    const kind = OBJECT_KINDS[word];
    if (kind) return kind;
  }
  return "other";
}

/**
 * The first verb decides. App tool names often start with the app (`GMAIL_SEND_EMAIL`), so words that
 * are not verbs this table knows are skipped until the first one it knows.
 */
export function classifyBotsActionKind(toolName: string): BotsActionKind {
  const parts = actionWords(toolName);
  for (let index = 0; index < parts.length; index += 1) {
    const word = parts[index]!;
    const rest = parts.slice(index + 1);
    if (PLAIN_VERBS.has(word)) return "other";
    if (CHANGE_VERBS.has(word)) return objectKind(rest);
    const kind = VERB_KINDS[word];
    if (!kind) continue;
    // A request sent with the web's POST method names its endpoint, not an action to post.
    if (word === "post" && /^v\d+$/.test(rest[0] ?? "")) return "other";
    if ((word === "remove" || word === "archive") && rest.some((next) => SHARING_OBJECTS.has(next)))
      return "share";
    return kind;
  }
  return "other";
}

/** The browser actions the host can classify. Reads and navigation are never a business kind. */
export type ClassifiableComputerAction = "navigate" | "click" | "type" | "key";

export interface BotsComputerActionInput {
  action: ClassifiableComputerAction;
  /** The accessible name of the element the snapshot named, when the host has it. Untrusted. */
  elementName?: string | null;
  /** The element's role from the snapshot (`button`, `textbox`, `link`, ...). Untrusted. */
  elementRole?: string | null;
  /** The WHATWG-normalized host of the page the action runs on. */
  host?: string | null;
}

/**
 * The business kind of a browser action, or `other`.
 *
 * - `click` reads the element's role and accessible name: a button that says "Send", "Delete",
 *   "Buy", "Share" or "Post" is that kind. A name alone cannot make a click safer.
 * - `type` is `credential_change` when the field's role or name says password/sign-in/security,
 *   because a Bot never types a credential. An ordinary text field is `other`.
 * - `key` and `navigate` are `other`: pressing Enter or opening a page is not itself pay/delete/etc.
 *   The caller still applies the ask floor; `other` never means safe.
 */
export function classifyBotsComputerAction(input: BotsComputerActionInput): BotsActionKind {
  if (input.action !== "click" && input.action !== "type") return "other";
  const role = (input.elementRole ?? "").toLowerCase();
  const name = input.elementName ?? "";
  const words = actionWords(name);
  if (input.action === "type") {
    if (
      role === "password" ||
      /pass[-_ ]?phrase/i.test(name) ||
      words.some((word) =>
        [
          "password",
          "passcode",
          "credential",
          "credentials",
          "secret",
          "otp",
          "2fa",
          "mfa",
        ].includes(word),
      )
    )
      return "credential_change";
    return "other";
  }
  // A click's kind is the first verb its label reads as, with the same word tables as a tool name.
  const labelled = classifyBotsActionKind(name);
  if (labelled !== "other") return labelled;
  // Some labels are only an object ("Payment", "Delete account"); the object still names the kind.
  return objectKind(words);
}
