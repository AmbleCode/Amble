import type { AccountStatus } from "@/desktop/host";

export type SignInMethod = NonNullable<AccountStatus["provider"]>;

const METHODS = new Set<unknown>(["apple", "google", "github", "email"]);

function isSignInMethod(value: unknown): value is SignInMethod {
  return METHODS.has(value);
}

/**
 * The method an account record names on its own. Supabase's `provider` is the original sign-up
 * method, so it is ambiguous once several are linked.
 */
export function linkedSignInMethod(
  metadata: { provider?: unknown; providers?: unknown } | null | undefined,
): SignInMethod | null {
  if (Array.isArray(metadata?.providers) && metadata.providers.length !== 1) return null;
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
