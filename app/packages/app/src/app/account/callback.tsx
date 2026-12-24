import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { submitOAuthCallback } from "@/features/account-billing/account";

function first(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

/**
 * Native OAuth return route (`translate`d from `amble://account/callback` by
 * `+native-intent`). The router consumes the deep link before the Linking
 * listener can see it, so this route hands the pending attempt its state/code
 * and returns to Settings. It renders nothing; a missing, mismatched or forged
 * callback is ignored by `submitOAuthCallback` and still returns to Settings.
 */
export default function AccountCallbackRoute() {
  const params = useLocalSearchParams<{
    state?: string | string[];
    code?: string | string[];
    error?: string | string[];
  }>();
  const router = useRouter();
  const state = first(params.state);
  const code = first(params.code);
  const error = first(params.error);
  useEffect(() => {
    submitOAuthCallback({ state, code, error });
    router.replace("/settings/account");
  }, [state, code, error, router]);
  return null;
}
