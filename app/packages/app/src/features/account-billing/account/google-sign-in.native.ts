import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import type { GoogleIdentityResult } from "./google-sign-in";

type GoogleSDK = typeof import("react-native-nitro-google-signin");
interface GoogleConfiguration {
  webClientId: string;
  iosClientId?: string;
}
type AttemptOutcome = { identity: GoogleIdentityResult } | { failure: string };

let pending = false;

function nativeConfiguration(): GoogleConfiguration | null {
  const config = Constants.expoConfig?.extra?.googleSignIn;
  const clientId = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
  if (
    Constants.expoConfig?.extra?.fdroidBuild ||
    !config ||
    typeof config.webClientId !== "string" ||
    !clientId.test(config.webClientId) ||
    (Platform.OS === "ios" &&
      (typeof config.iosClientId !== "string" || !clientId.test(config.iosClientId))) ||
    (Platform.OS !== "android" && Platform.OS !== "ios")
  )
    return null;
  return config;
}

function nativeFailure(
  error: unknown,
  codes: GoogleSDK["statusCodes"],
  isCurrent: () => boolean,
): AttemptOutcome {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (!isCurrent() || code === codes.SIGN_IN_CANCELLED) return { identity: null };
  if (code === codes.PLAY_SERVICES_NOT_AVAILABLE) return { identity: "unavailable" };
  // Native errors can carry tokens, account details or SDK configuration. Keep
  // only the bounded diagnostic; never attach the provider error as a cause.
  return {
    failure:
      code === codes.DEVELOPER_ERROR ? "ACCOUNT_OAUTH_SETUP_FAILED" : "ACCOUNT_REQUEST_FAILED",
  };
}

async function presentIdentity(
  google: GoogleSDK["GoogleOneTapSignIn"],
  config: GoogleConfiguration,
  isCurrent: () => boolean,
  onPresenting: () => void,
): Promise<GoogleIdentityResult> {
  if (Platform.OS === "android") await google.checkPlayServices(false);
  if (!isCurrent()) return null;
  const nonce = Array.from(await Crypto.getRandomBytesAsync(32), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  if (!isCurrent()) return null;
  google.configure({
    webClientId: config.webClientId,
    ...(Platform.OS === "ios" ? { iosClientId: config.iosClientId } : {}),
    nonce: hashedNonce,
    offlineAccess: false,
    autoSelectOnSignIn: false,
  });
  // Explicit selection supports first-time sign-up. Silent restore could return
  // an older token without this attempt's nonce.
  onPresenting();
  const result = await google.presentExplicitSignIn();
  if (!isCurrent() || result.type === "cancelled") return null;
  if (
    result.type !== "success" ||
    typeof result.data?.idToken !== "string" ||
    !result.data.idToken ||
    result.data.idToken.length > 16384
  )
    throw new Error("ACCOUNT_RESPONSE_INVALID");
  return { idToken: result.data.idToken, nonce };
}

async function runNativeAttempt(
  sdk: GoogleSDK,
  config: GoogleConfiguration,
  isCurrent: () => boolean,
): Promise<GoogleIdentityResult> {
  let needsCleanup = false;
  let outcome: AttemptOutcome;
  try {
    outcome = {
      identity: await presentIdentity(sdk.GoogleOneTapSignIn, config, isCurrent, () => {
        needsCleanup = true;
      }),
    };
  } catch (error) {
    outcome = nativeFailure(error, sdk.statusCodes, isCurrent);
  }
  // Supabase owns the session. Clear the SDK's local cache before accepting the
  // identity, without revoking the user's Google grant. Cleanup failure denies it.
  if (needsCleanup) {
    const cleared = await sdk.GoogleOneTapSignIn.signOut().then(
      () => true,
      () => false,
    );
    if (!cleared) throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  }
  if ("failure" in outcome) throw new Error(outcome.failure);
  return outcome.identity;
}

export async function requestGoogleIdentity(
  isCurrent: () => boolean,
): Promise<GoogleIdentityResult> {
  const config = nativeConfiguration();
  if (!config) return "unavailable";
  if (pending) throw new Error("ACCOUNT_REQUEST_INVALID");
  pending = true;
  try {
    // Older installed binaries and F-Droid keep the existing PKCE browser flow.
    let sdk: GoogleSDK;
    try {
      sdk = await import("react-native-nitro-google-signin");
    } catch {
      return "unavailable";
    }
    if (!isCurrent()) return null;
    return await runNativeAttempt(sdk, config, isCurrent);
  } finally {
    pending = false;
  }
}
