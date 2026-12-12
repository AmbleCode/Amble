import type { AccountStatus } from "@/desktop/host";

export type SignInMethod = NonNullable<AccountStatus["provider"]>;

const METHODS = new Set<unknown>(["apple", "google", "github", "email"]);

function isSignInMethod(value: unknown): value is SignInMethod {
  return METHODS.has(value);
}

const EMAIL_AMR = new Set<unknown>(["password", "otp", "magiclink", "email/signup"]);

/** How this session signed in, from its access token's `amr` claim. Display only, never authority. */
function sessionAmr(accessToken: string | undefined): "email" | "oauth" | null {
  try {
    const payload = accessToken?.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/");
    if (!payload) return null;
    const { amr } = JSON.parse(atob(payload)) as { amr?: Array<{ method?: unknown }> };
    if (amr?.some((entry) => EMAIL_AMR.has(entry?.method))) return "email";
    return amr?.some((entry) => entry?.method === "oauth") ? "oauth" : null;
  } catch {
    return null;
  }
}

/**
 * The method for a session this device holds no record of. A password or emailed code is named by
 * the session itself; an OAuth session only when one OAuth provider is linked. Supabase's
 * `provider` is the original sign-up method, so on its own it is ambiguous once several are linked.
 */
export function linkedSignInMethod(
  metadata: { provider?: unknown; providers?: unknown } | null | undefined,
  accessToken?: string,
): SignInMethod | null {
  const amr = sessionAmr(accessToken);
  if (amr === "email") return "email";
  const providers = Array.isArray(metadata?.providers) ? metadata.providers : null;
  if (providers && providers.length !== 1) {
    const oauth = providers.filter((provider) => provider !== "email");
    return amr === "oauth" && oauth.length === 1 && isSignInMethod(oauth[0]) ? oauth[0] : null;
  }
  return isSignInMethod(metadata?.provider) ? metadata.provider : null;
}

export function encodeSignInMethod(userId: string, provider: SignInMethod): string {
  return JSON.stringify({ userId, provider });
}

/** The method recorded on this device, only for the same account. */
export function rememberedSignInMethod(raw: string | null, userId: string): SignInMethod | null {
  if (!raw || raw.length > 256) return null;
  try {
    const value = JSON.parse(raw) as { userId?: unknown; provider?: unknown } | null;
    return value?.userId === userId && isSignInMethod(value.provider) ? value.provider : null;
  } catch {
    return null;
  }
}
