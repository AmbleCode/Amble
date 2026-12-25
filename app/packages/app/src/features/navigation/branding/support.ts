export const AMBLE_SUPPORT_EMAIL = "support@lyrestudio.net";
export const AMBLE_WEBSITE_URL = "https://www.amblecode.com/";
export const AMBLE_RELEASES_URL = "https://github.com/AmbleCode/amble-releases/releases";
export const AMBLE_ISSUES_URL = "https://github.com/AmbleCode/amble-releases/issues/new";
export const AMBLE_COMMUNITY_URL = "https://discord.gg/2DvqFBDa2V";
export const AMBLE_DONATION_URL = "https://buy.stripe.com/7sY4gza4n9O58fzaIU6Na03";

/**
 * Attribute a shared product link to the caller's referral code. A missing or
 * empty code leaves the link untouched, so a share never invents, caches or
 * carries a code the billing service did not supply.
 */
export function withReferralCode(url: string, code: string | null | undefined): string {
  if (!code) return url;
  return `${url}?ref=${encodeURIComponent(code)}`;
}
