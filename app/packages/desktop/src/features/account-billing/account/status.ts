const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const messages = {
  ACCOUNT_AUTH_REQUIRED: "Sign in when you want to use an Amble cloud service.",
  ACCOUNT_AUTH_FAILED: "Sign-in did not finish. Try again.",
  ACCOUNT_PASSWORD_INCORRECT:
    "That email and password did not match. Check the password and try again.",
  ACCOUNT_EMAIL_UNCONFIRMED:
    "This email is not confirmed yet. Use “Email me a sign-in code” to confirm it.",
  ACCOUNT_PASSWORD_NOT_SET:
    "This account has no password yet. Use “Email me a sign-in code” instead.",
  ACCOUNT_PASSWORD_INVALID: "Enter a password up to 1024 characters.",
  ACCOUNT_RATE_LIMITED: "Too many attempts. Wait a minute and try again.",
  ACCOUNT_SETUP_REQUIRED: "Amble account services are not configured for this build.",
  ACCOUNT_UNAVAILABLE: "Your account could not be verified. Try again.",
  ACCOUNT_STORAGE_UNAVAILABLE:
    "Secure account storage is unavailable. Complete any operating system credential prompt, then retry.",
  ACCOUNT_SERVER_CONFLICT: "Another host is connected to this account's managed services.",
  ACCOUNT_SUSPENDED: "This account is suspended. Contact support.",
} as const;
export type AccountCode = keyof typeof messages;
export type AccountPhase =
  | "unconfigured"
  | "signed-out"
  | "signing-in"
  | "connected"
  | "unavailable";
export interface AccountStatus {
  readonly phase: AccountPhase;
  readonly userId: string | null;
  readonly email: string | null;
  readonly provider?: "apple" | "google" | "github" | "email" | null;
  readonly code: AccountCode | null;
  readonly message: string;
  /** Something the owner must act on, shown in every phase. */
  readonly warning?: string;
  /** The account connects once an earlier sign-out reaches the computer. */
  readonly awaitingSignOut?: boolean;
}

function invalid(): never {
  throw new Error("ACCOUNT_STATUS_INVALID: Account status could not be displayed.");
}

function displayUser(value: unknown): { userId: string; email: string | null } {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const user = value as Record<string, unknown>;
  if (typeof user.id !== "string" || !UUID.test(user.id)) invalid();
  if (
    user.email != null &&
    (typeof user.email !== "string" ||
      user.email.length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email))
  )
    invalid();
  return { userId: user.id, email: typeof user.email === "string" ? user.email : null };
}

const defaultCodes: Record<AccountPhase, AccountCode | null> = {
  unconfigured: "ACCOUNT_SETUP_REQUIRED",
  "signed-out": "ACCOUNT_AUTH_REQUIRED",
  "signing-in": null,
  connected: null,
  unavailable: "ACCOUNT_UNAVAILABLE",
};

/** Project only validated display fields. Tokens, raw errors and entitlements never cross here. */
export function publicAccountStatus(value: unknown): AccountStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const input = value as Record<string, unknown>;
  if (
    typeof input.phase !== "string" ||
    !["unconfigured", "signed-out", "signing-in", "connected", "unavailable"].includes(input.phase)
  )
    invalid();
  const phase = input.phase as AccountPhase;
  if (
    input.code != null &&
    (typeof input.code !== "string" || !Object.hasOwn(messages, input.code))
  )
    invalid();
  let userId: string | null = null;
  let email: string | null = null;
  let provider: AccountStatus["provider"] = null;
  if (phase === "connected") {
    if (input.code != null) invalid();
    ({ userId, email } = displayUser(input.user));
    const method = (input.user as Record<string, unknown>).provider;
    if (method === "apple" || method === "google" || method === "github" || method === "email")
      provider = method;
  }
  const code = (input.code as AccountCode | null | undefined) ?? defaultCodes[phase];
  let message = "Complete sign-in to continue.";
  if (phase === "connected") message = "Signed in to Amble cloud services.";
  if (code) message = messages[code];
  return Object.freeze({
    phase,
    userId,
    email,
    ...(provider ? { provider } : {}),
    code,
    message,
  });
}
