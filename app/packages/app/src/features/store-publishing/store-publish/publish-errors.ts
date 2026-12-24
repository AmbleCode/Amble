import type { TFunction } from "i18next";
import { storePublishEn } from "@/i18n/resources/store-publish-en";

/**
 * English message catalog for model-originated copy. The model stores these strings (tests and
 * non-React callers read them); the UI maps them back to a translation key with
 * `localizePublishText`.
 */
export const PUBLISH_MESSAGES = storePublishEn.messages;

/** Host execution failures can contain process stderr. Never render those bytes. */
export function publishFailureMessage(message: string): string {
  if (/signing|keystore|certificate|provision/i.test(message)) {
    return PUBLISH_MESSAGES.signing;
  }
  if (/credential|authentication|permission|unauthoriz|forbidden/i.test(message)) {
    return PUBLISH_MESSAGES.access;
  }
  if (/build|gradle|compil/i.test(message)) {
    return PUBLISH_MESSAGES.build;
  }
  return PUBLISH_MESSAGES.stopped;
}

interface HostPattern {
  pattern: RegExp;
  key: string;
  params?: (match: RegExpExecArray) => Record<string, string>;
}

const HOST = "host";
// Host prerequisite and plan text has stable ids but English prose. Known sentences are mapped
// here; unknown text (newer hosts, process output) falls through to the host string unchanged.
const HOST_PATTERNS: readonly HostPattern[] = [
  {
    pattern: /^(Google Play|App Store Connect) credentials$/,
    key: `${HOST}.credentials`,
    params: (m) => ({ store: m[1] }),
  },
  {
    pattern: /^This project publishes as (.+)\.$/,
    key: `${HOST}.identityOk`,
    params: (m) => ({ identifier: m[1] }),
  },
  {
    pattern: /^Your work will be committed and pushed to (.+)\.$/,
    key: `${HOST}.gitOk`,
    params: (m) => ({ target: m[1] }),
  },
  {
    pattern: /^Install fastlane once \(free, open source\), then check again\. Run: (.+)$/s,
    key: `${HOST}.fastlaneFix`,
    params: (m) => ({ command: m[1] }),
  },
  {
    pattern: /^A (Google Play|App Store Connect) credential file is connected for this project\.$/,
    key: `${HOST}.credentialsOk`,
    params: (m) => ({ store: m[1] }),
  },
  {
    pattern: /^No (Google Play|App Store Connect) credentials are connected for this project\.$/,
    key: `${HOST}.credentialsMissing`,
    params: (m) => ({ store: m[1] }),
  },
  {
    pattern:
      /^Put (.+) in \.(?:amble|amble)\/store\/ inside the project, or point (.+) at it\. Keep credentials out of commits\.$/,
    key: `${HOST}.credentialsFix`,
    params: (m) => ({ file: m[1], env: m[2] }),
  },
  {
    pattern: /^Run this on a Mac\. See (.+)\.$/,
    key: `${HOST}.nextNeedsMac`,
    params: (m) => ({ doc: m[1] }),
  },
  {
    pattern:
      /^Saved to \.(?:amble|amble)\/store\/(.+) on this computer\. It is never uploaded to (?:Amble|Amble)\.$/,
    key: `${HOST}.savedCredential`,
    params: (m) => ({ file: m[1] }),
  },
  {
    pattern: /^Saved (.+) as expo\.android\.package in app\.json\.$/,
    key: `${HOST}.savedIdentityAndroid`,
    params: (m) => ({ identifier: m[1] }),
  },
  {
    pattern: /^Saved (.+) as expo\.ios\.bundleIdentifier in app\.json\.$/,
    key: `${HOST}.savedIdentityIos`,
    params: (m) => ({ identifier: m[1] }),
  },
  {
    pattern: /^This key is missing (.+)\. Check that you downloaded the right file\.$/,
    key: `${HOST}.credentialMissingFields`,
    params: (m) => ({ fields: m[1] }),
  },
  {
    pattern: /^This key needs (.+)\. Check that you copied the whole file\.$/,
    key: "messages.keyNeeds",
    params: (m) => ({ fields: m[1] }),
  },
];

// Exact host and model sentences: [English, key under storePublish].
const EXACT_ENTRIES: ReadonlyArray<readonly [string, string]> = [
  ...Object.entries(PUBLISH_MESSAGES)
    .filter(([key]) => key !== "keyNeeds")
    .map(([key, text]) => [text, `messages.${key}`] as const),
  ...Object.entries(storePublishEn.host)
    .filter(([, text]) => !text.includes("{{"))
    .map(([key, text]) => [text, `${HOST}.${key}`] as const),
];
const EXACT = new Map<string, string>(EXACT_ENTRIES.map(([text, key]) => [text, key]));

/**
 * Translate model- or host-originated prose. Unknown strings are returned unchanged so a newer
 * host's wording is never hidden behind a stale translation.
 */
export function localizePublishText(t: TFunction, text: string): string {
  if (!text) return text;
  const exact = EXACT.get(text);
  if (exact) return t(`storePublish.${exact}`);
  for (const { pattern, key, params } of HOST_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return t(`storePublish.${key}`, params?.(match) ?? {});
  }
  return text;
}
