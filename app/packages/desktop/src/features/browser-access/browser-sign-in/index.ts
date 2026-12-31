import type { WebContents } from "electron";
import {
  acceptBrowserCertificate,
  browserCertificateOffer,
  watchBrowserCertificates,
} from "./certificates.js";
import {
  answerBrowserSignIn,
  browserSignInRequest,
  watchBrowserSignIn,
  type BrowserSignInCredentials,
} from "./sign-in.js";

export const BROWSER_SIGN_IN_CHANNEL = "paseo:browser:sign-in";

export function watchBrowserGuestAccess(guest: WebContents): void {
  watchBrowserSignIn(guest);
  watchBrowserCertificates(guest);
}

function readCredentials(value: unknown): BrowserSignInCredentials | null {
  const { username, password } = (value ?? {}) as Record<string, unknown>;
  return typeof username === "string" && typeof password === "string"
    ? { username, password }
    : null;
}

/** One request from the window that shows `guest`. */
export function handleBrowserGuestAccess(guest: WebContents, input: Record<string, unknown>) {
  switch (input.action) {
    case "state":
      return {
        signIn: browserSignInRequest(guest),
        certificate: browserCertificateOffer(guest),
      };
    case "answer":
      answerBrowserSignIn(guest, input.id, readCredentials(input.credentials));
      return null;
    case "accept-certificate":
      return { accepted: acceptBrowserCertificate(guest, input.site) };
    default:
      throw new Error("BROWSER_SIGN_IN_REQUEST_INVALID");
  }
}
