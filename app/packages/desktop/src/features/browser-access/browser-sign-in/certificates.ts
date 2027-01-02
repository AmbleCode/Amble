// Adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research):
// apps/desktop/electron/preview-guest-certificates.ts.
//
// Decided on the guest's own `certificate-error` event, not on the session's
// verify procedure: the event speaks for one browser tab only and runs after
// Chromium's verdict, so an accepted certificate is never touched here.
import type { Certificate, Session, WebContents } from "electron";
import { mayOpenUntrustedCertificate } from "./policy.js";

export interface BrowserCertificateOffer {
  /** Host and port the confirmation names. */
  site: string;
  url: string;
}

// "Open anyway" answers: exact host, port and certificate, per profile.
// In memory only, so they end with the app.
const exceptions = new WeakMap<Session, Set<string>>();

// The certificate each tab's current page failed on, if the person may accept it.
const offers = new WeakMap<WebContents, BrowserCertificateOffer & { key: string }>();

export function watchBrowserCertificates(guest: WebContents): void {
  guest.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) offers.delete(guest);
  });
  guest.on(
    "certificate-error",
    (event, rawUrl: string, error: string, certificate: Certificate, callback, isMainFrame) => {
      const url = new URL(rawUrl);
      const site = `${url.hostname}:${url.port || "443"}`;
      const key = `${site} ${certificate.fingerprint}`;
      const allowed = mayOpenUntrustedCertificate(rawUrl, error);
      event.preventDefault();
      if (allowed && exceptions.get(guest.session)?.has(key)) {
        callback(true);
        return;
      }
      if (allowed && isMainFrame) offers.set(guest, { key, site, url: rawUrl });
      callback(false);
    },
  );
}

export function browserCertificateOffer(guest: WebContents): BrowserCertificateOffer | null {
  const offer = offers.get(guest);
  return offer ? { site: offer.site, url: offer.url } : null;
}

/** The person confirmed "Open anyway" for the site this tab failed on. */
export function acceptBrowserCertificate(guest: WebContents, site: unknown): boolean {
  const offer = offers.get(guest);
  if (!offer || offer.site !== site) return false;
  const accepted = exceptions.get(guest.session) ?? new Set<string>();
  exceptions.set(guest.session, accepted.add(offer.key));
  offers.delete(guest);
  return true;
}
