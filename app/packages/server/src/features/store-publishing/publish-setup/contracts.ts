import { z } from "zod";
import { redactSecrets } from "../../safety/secret-redaction/index.js";

// Ruby shapes the log redactor does not cover: `ENV["X_TOKEN"] = "v"`, `password("v")`,
// `ENV.store("X_PASSWORD", "v")` and the Appfile style `x_password "v"`.
const SECRET_NAME = "(?:password|passwd|pass_?phrase|secret|token|api[_-]?key|private[_-]?key)";
const RUBY_SECRET = new RegExp(
  `${SECRET_NAME}[\\w.-]*(?:["']?\\]\\s*(?:\\|\\|)?=|\\(|["']\\s*(?:,|=>))\\s*["'][^"'\\n]+["']`,
  "i",
);
const RUBY_SECRET_COMMAND = new RegExp(
  `^[ \\t]*\\w*${SECRET_NAME}\\w*[ \\t]+["'][^"'\\n]+["']`,
  "im",
);

/** True when text carries something shaped like a key, token or password. Best effort. */
export const holdsSecret = (text: string): boolean =>
  redactSecrets(text, { urls: true }) !== text ||
  RUBY_SECRET.test(text) ||
  RUBY_SECRET_COMMAND.test(text);

// Values end up inside Ruby string literals: no quotes, backslashes, `#` or line breaks.
const rubySafe = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[^"'\\#\p{Cc}]+$/u, "Quotes, backslashes, # and line breaks are not allowed.");

const BundleId = z
  .string()
  .max(200)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9-]*(\.[a-zA-Z0-9][a-zA-Z0-9-]*)+$/);
const PackageName = z
  .string()
  .max(200)
  .regex(/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/);
/** `en`, `en-US`, `zh-Hans`. Also the only free path segment a change can name. */
const Locale = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,4}){0,2}$/);
const TeamId = z.string().regex(/^[A-Z0-9]{5,20}$/);
const List = (item: z.ZodType<string>) => z.array(item).min(1).max(40);

export const IOS_LISTING_FIELDS = [
  "name",
  "subtitle",
  "description",
  "keywords",
  "release_notes",
  "promotional_text",
  "marketing_url",
  "support_url",
  "privacy_url",
] as const;
export const ANDROID_LISTING_FIELDS = [
  "title",
  "short_description",
  "full_description",
  "changelog",
] as const;

/**
 * Every change the assistant can propose. Strict objects: no paths, file contents, commands,
 * keys or passwords exist in this vocabulary.
 */
export const PublishSetupChangeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("app-identity"),
    platform: z.enum(["ios", "android"]),
    identifier: z.string().min(3).max(200),
  }),
  z.strictObject({
    kind: z.literal("appfile"),
    bundleIdentifier: BundleId.optional(),
    packageName: PackageName.optional(),
    appleTeamId: TeamId.optional(),
    appStoreConnectTeamId: z
      .string()
      .regex(/^[0-9]{3,20}$/)
      .optional(),
    appleId: rubySafe(200)
      .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
      .optional(),
    /** Point fastlane at the Play key already saved in Publish, by path. Never its contents. */
    useSavedPlayKey: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal("screenshots"),
    platform: z.enum(["ios", "android"]),
    locales: List(Locale).optional(),
    devices: List(rubySafe(80)).optional(),
    scheme: rubySafe(120).optional(),
    appPackageName: PackageName.optional(),
  }),
  z.strictObject({
    kind: z.literal("listing-text"),
    platform: z.enum(["ios", "android"]),
    locale: Locale,
    field: z.enum([...IOS_LISTING_FIELDS, ...ANDROID_LISTING_FIELDS]),
    text: z.string().min(1).max(4000),
  }),
]);
export type PublishSetupChange = z.infer<typeof PublishSetupChangeSchema>;

export const GetPublishSetupSchema = z.strictObject({});
export const ChangePublishSetupSchema = z.strictObject({
  change: PublishSetupChangeSchema,
  /** One plain sentence shown to the person on the approval card. */
  reason: z.string().max(300).optional(),
});

export const PUBLISH_SETUP_REFUSALS = {
  PUBLISH_SETUP_DENIED:
    "This chat does not have Publish access to this project, so nothing was read or changed.",
  PUBLISH_SETUP_UNATTENDED:
    "Setup changes need the person in the chat. Scheduled, background, delegated and agent-sent turns cannot make them. Ask the person to send a message here, then try again.",
  PUBLISH_SETUP_MODE:
    "Setup changes are only made in a permission mode that asks first. Ask the person to switch this chat to its ask-first (default) mode.",
  PUBLISH_SETUP_INVALID: "That change is not valid.",
  PUBLISH_SETUP_SECRET:
    "That looks like it contains a key, token or password. The assistant never writes secrets; the person adds them in Publish.",
  PUBLISH_SETUP_PATH:
    "The target file is not a plain file inside this project, so it was not touched.",
  PUBLISH_SETUP_CUSTOM:
    "That file sets this value with custom code. It was left alone; the person can edit it.",
  PUBLISH_SETUP_UNCHANGED: "The project already has these values. Nothing needed to change.",
  PUBLISH_SETUP_BUSY: "Another setup change is still waiting for the person's answer.",
  PUBLISH_SETUP_NOT_APPROVED: "The person did not approve this change, so nothing was written.",
  PUBLISH_SETUP_STALE: "The file changed while waiting for approval, so nothing was written.",
  PUBLISH_SETUP_UNAVAILABLE: "Publish setup is unavailable right now.",
} as const;
export type PublishSetupRefusal = keyof typeof PUBLISH_SETUP_REFUSALS;

export class PublishSetupError extends Error {
  constructor(
    readonly code: PublishSetupRefusal,
    detail?: string,
  ) {
    super(detail ?? PUBLISH_SETUP_REFUSALS[code]);
    this.name = "PublishSetupError";
  }
}
