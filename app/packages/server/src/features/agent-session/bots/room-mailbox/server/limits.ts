// Blind rooms mailbox capacity defaults (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/limits.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
export interface MailboxLimits {
  maxEnvelopeBytes: number;
  ttlSeconds: number;
  maxWaitSeconds: number;
  maxInboxes: number;
  maxSendersPerInbox: number;
  maxPendingPerInbox: number;
  maxPendingBytesPerInbox: number;
  maxPendingPerSender: number;
  maxTotalBytes: number;
  sendsPerMinutePerSender: number;
  ownerRequestsPerMinutePerInbox: number;
  registrationsPerMinute: number;
  registrationsPerHourPerClient: number;
  failedAuthPerMinutePerClient: number;
  maxWaiters: number;
  maxWaitersPerInbox: number;
  inboxIdleDays: number;
}

export const DEFAULT_LIMITS: Readonly<MailboxLimits> = Object.freeze({
  maxEnvelopeBytes: 262_144,
  ttlSeconds: 604_800,
  maxWaitSeconds: 25,
  maxInboxes: 1_000_000,
  maxSendersPerInbox: 64,
  maxPendingPerInbox: 2_000,
  maxPendingBytesPerInbox: 67_108_864,
  maxPendingPerSender: 500,
  maxTotalBytes: 4_294_967_296,
  sendsPerMinutePerSender: 600,
  ownerRequestsPerMinutePerInbox: 600,
  registrationsPerMinute: 6,
  registrationsPerHourPerClient: 10,
  failedAuthPerMinutePerClient: 120,
  maxWaiters: 2_000,
  maxWaitersPerInbox: 8,
  inboxIdleDays: 90,
});

const VARIABLES: Readonly<Record<keyof MailboxLimits, string>> = {
  maxEnvelopeBytes: "MAILBOX_MAX_ENVELOPE_BYTES",
  ttlSeconds: "MAILBOX_TTL_SECONDS",
  maxWaitSeconds: "MAILBOX_MAX_WAIT_SECONDS",
  maxInboxes: "MAILBOX_MAX_INBOXES",
  maxSendersPerInbox: "MAILBOX_MAX_SENDERS_PER_INBOX",
  maxPendingPerInbox: "MAILBOX_MAX_PENDING_PER_INBOX",
  maxPendingBytesPerInbox: "MAILBOX_MAX_PENDING_BYTES_PER_INBOX",
  maxPendingPerSender: "MAILBOX_MAX_PENDING_PER_SENDER",
  maxTotalBytes: "MAILBOX_MAX_TOTAL_BYTES",
  sendsPerMinutePerSender: "MAILBOX_SENDS_PER_MINUTE_PER_SENDER",
  ownerRequestsPerMinutePerInbox: "MAILBOX_OWNER_REQUESTS_PER_MINUTE_PER_INBOX",
  registrationsPerMinute: "MAILBOX_REGISTRATIONS_PER_MINUTE",
  registrationsPerHourPerClient: "MAILBOX_REGISTRATIONS_PER_HOUR_PER_CLIENT",
  failedAuthPerMinutePerClient: "MAILBOX_FAILED_AUTH_PER_MINUTE_PER_CLIENT",
  maxWaiters: "MAILBOX_MAX_WAITERS",
  maxWaitersPerInbox: "MAILBOX_MAX_WAITERS_PER_INBOX",
  inboxIdleDays: "MAILBOX_INBOX_IDLE_DAYS",
};

export function limitsFromEnv(
  env: Record<string, string | undefined> = process.env,
): MailboxLimits {
  const values: MailboxLimits = { ...DEFAULT_LIMITS };
  for (const [key, name] of Object.entries(VARIABLES) as Array<[keyof MailboxLimits, string]>) {
    const raw = env[name];
    if (raw === undefined || raw.trim() === "") continue;
    const trimmed = raw.trim();
    const value = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new Error(`${name} must be a positive integer.`);
    values[key] = value;
  }
  return values;
}

export function inboxesRegistrationCanFill(limits: MailboxLimits): number {
  return limits.registrationsPerMinute * 60 * 24 * limits.inboxIdleDays;
}
