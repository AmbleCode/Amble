import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";

export const supportsAppleSignIn = true;
export async function requestAppleIdentity(): Promise<{ idToken: string; nonce: string } | null> {
  if (!(await AppleAuthentication.isAvailableAsync()))
    throw new Error("ACCOUNT_PROVIDER_UNAVAILABLE");
  const nonce = Array.from(await Crypto.getRandomBytesAsync(32), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const state = Crypto.randomUUID();
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
      state,
    });
    if (!credential.identityToken || credential.state !== state)
      throw new Error("ACCOUNT_RESPONSE_INVALID");
    return { idToken: credential.identityToken, nonce };
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ERR_REQUEST_CANCELED"
    )
      return null;
    // Native provider errors may contain credentials; retain only the public diagnostic code.
    // eslint-disable-next-line preserve-caught-error
    throw new Error("ACCOUNT_REQUEST_FAILED");
  }
}
