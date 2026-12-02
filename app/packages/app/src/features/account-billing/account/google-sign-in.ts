export interface GoogleIdentity {
  idToken: string;
  nonce: string;
}
export type GoogleIdentityResult = GoogleIdentity | null | "unavailable";

// Native SDKs are never loaded into a web or Electron bundle.
export async function requestGoogleIdentity(
  _isCurrent: () => boolean,
): Promise<GoogleIdentityResult> {
  return "unavailable";
}
