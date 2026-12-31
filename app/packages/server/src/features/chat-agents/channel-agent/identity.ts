/**
 * Platform identity aliasing for sender allow-lists (portions
 * Copyright (c) 2025 Nous Research, MIT). A phone
 * number is the same sender however it was typed, so a list entry written as `+1 (555) 123-4567`
 * matches the `wa_id` `15551234567` the platform delivers. Every other platform keeps exact ids:
 * resolving names or display forms is mutable and attackable.
 */
export function canonicalSenderId(platform: string, id: string): string {
  // An email address (Webex identifies people by one) is the same sender in any letter case.
  if (platform === "email" || platform === "webex" || platform === "irc")
    return id.trim().toLowerCase();
  // An iMessage address is an email address or a phone number.
  if (platform === "imessage" && id.includes("@")) return id.trim().toLowerCase();
  if (platform !== "whatsapp-cloud" && platform !== "sms" && platform !== "imessage") return id;
  const digits = id.replace(/[\s()+.-]/gu, "");
  return /^[0-9]{5,20}$/u.test(digits) ? digits : id;
}

/** Whether `id` is on `list`, comparing the canonical form on both sides. */
export function senderListed(platform: string, list: readonly string[], id: string): boolean {
  const wanted = canonicalSenderId(platform, id);
  return list.some((entry) => canonicalSenderId(platform, entry) === wanted);
}
