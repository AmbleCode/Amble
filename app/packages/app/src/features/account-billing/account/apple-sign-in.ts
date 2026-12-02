export const supportsAppleSignIn = false;
export async function requestAppleIdentity(): Promise<{ idToken: string; nonce: string } | null> {
  throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
}
