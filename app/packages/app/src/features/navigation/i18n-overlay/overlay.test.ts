import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { en as paseoEn } from "@/i18n/resources/en";
import { es as paseoEs } from "@/i18n/resources/es";
import { BOT_SETTINGS_UI_COPY } from "@/i18n/resources/bot-settings-ui-copy";
import { en } from "./locales/en";
import { es, esDelta } from "./locales/es";
import { mergeResources } from "./merge";

// sha256 of the key-sorted bundle i18next served before the overlay existed (Amble strings inline
// in the base locale files). The overlay must reproduce it exactly, apart from the base keys the
// old snapshot was missing; those are removed below before hashing. The hashes were re-pinned on
// 2026-11-25 after a base string fill, the computer-settings text change and the
// removal of the external remote-desktop gateway wording.
//
// Re-pinned 2026-11-26 (v0.2.2 candidate) after auditing `git diff 3848c24428..HEAD` for the
// locale files and overlay locales: every removal was intended (labels deleted with the removed provider and the
// provider, the retired hosted-model notices reworded, `notesHint` clarified, the bundled-locale
// reader replaced by the on-demand web module) and every addition belongs to a merged Amble
// feature. No Amble product naming or existing translation was lost, so the new served bundle is
// the reviewed baseline. The newer-namespace exclusions below still keep added feature strings out
// of the comparison.
//
// Re-pinned again after the `amble/v022-ui-cleanup` merge: that branch restructured the
// `botsHermes` group into `botCheckpoints`/`botCurator`/`botImport` (all now excluded), turned the
// English-environment `setBy` text into a plain-language line, translated the Settings "Sync"
// heading and added the `botsActions`/`scheduleRunOn` namespaces (excluded). Every changed string
// is the reviewed UI cleanup; no Amble naming or older translation was removed.
//
// Re-pinned 2026-11-26 (v0.2.2 release line) after comparing the served bundles key by key with
// `ebb8c94a80`, whose rebuilt bundles reproduced all ten previous hashes. Outside the excluded
// paths, the only removal is the unused `onboarding.setup.steps.phone.tailscale.title`. The only
// changed strings are base wording (settings group, notification mode, skills and
// pairing text, plus es/fr/pt-BR onboarding translations) and the Take control sentence in the
// remote desktop help article. Additions are base keys, public links, Apple Watch and Bots
// strings, and in uk the Ukrainian strings that were missing for them.
//
// Re-pinned 2026-11-27 for ar, es, fr, ja, ko, pt-BR, ru, uk and zh-CN after text-only changes: the
// notification mode `mine`/`all` descriptions no longer promise alerts when prompts finish (now
// off by default) and point to the event choices, matching English; es/ru remote desktop help now
// says the viewer takes control when allowed, matching English. No key was added or removed.
//
// Re-pinned 2026-12-18 after removing the retired structured-review surface and its
// `review.structured` strings from every locale. The Bot settings UI copy added as root-level
// sentences is excluded below, like the newer namespaces, so it does not enter this comparison.
//
// Re-pinned 2026-12-19 for the Appearance "Send behavior" settings strings added to every locale.
const PRE_OVERLAY_HASH: Record<string, string> = {
  ar: "26cd1940739b8e04a8c1f6f1d5fa64a39bbc83457f39b00cc7446b01661639ee",
  en: "7cea929a7479a776f999a02e70ffaf055e3ce68aed5839bd406921dbe2230d00",
  es: "6679281b2bd4970498203622fb61a8db42bb030cbab073f1535230f03dabf20a",
  fr: "0e8c6bee24fe0a871c68bdb3d1247ebad13a5bfab25f2cdab6a702293814ad92",
  ja: "e124fbc8ce1cb8a1639b1471ea609c9b9fd289cec08672f0d98f85b9123ad2f3",
  ko: "a93bddf16c0a097caacb5986d3de73c200165b9c8d6644cc1bdcce7a4ffbd9a5",
  "pt-BR": "f67bd81a7b75478028e08068b1efed2a82aa5ae7c729b4fecb2660cba0d65e18",
  ru: "6e1ec23055a177fe527e14be2d616543e19300e2612962dac764a2b7f451d144",
  "zh-CN": "ca51ff31f4884b8c8f6c2cff85f308f12dc610b4b906f28249dacfdf56807135",
  uk: "237cc86f6c6be2b61cd5872657b565450251327077729afb6e5e82c626087608",
};

// Base keys added after Amble's previous baseline. The overlay takes them from the base.
const UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY = [
  "workspace.git.actions.unavailable.pushUpstreamGone",
  "settings.host.appearance.icon.auto",
  "settings.host.appearance.icon.autoDetected",
  "settings.host.appearance.icon.options.desktop",
  "settings.host.appearance.icon.options.mini",
  "settings.host.appearance.icon.options.workstation",
  "settings.host.appearance.icon.options.cloud",
  "settings.host.appearance.icon.options.container",
  "settings.host.appearance.icon.options.board",
  "settings.host.appearance.icon.options.terminal",
  "settings.host.connectionKinds.local",
  "settings.host.connectionKinds.relay",
  "settings.host.connectionKinds.tailscale",
  "settings.host.connectionKinds.ssh",
  "settings.host.connectionKinds.direct",
  "settings.host.connectionKinds.routed",
];

// Amble namespaces added after the snapshot was taken. They are removed before hashing too.
const AMBLE_KEYS_NEWER_THAN_PRE_OVERLAY = [
  "voicePreview",
  "appBadge",
  "shareIn",
  "botsHeadings",
  "replySpeed",
  "reactions",
  "computerControl",
  "agentBrowserPreview",
  "botsLiveVoice",
  "botsKnowledge",
  "credentialPool",
  "dangerousCommands",
  "botsHandoffCard",
  "botsActions",
  "scheduleRunOn",
  "setupWalkthrough",
  "skillLibrary",
  "botCheckpoints",
  "botCurator",
  "botImport",
  "connectors",
  "heartbeatTiming",
  "workspaceCleanup",
  "storePublish.consent",
  "storePublish.messages.consentFailed",
  "projectRemovalSchedules",
  "sharedChat",
  "productHelp.developerNoteTitle",
  "productHelp.developerNote",
  "productHelp.sendComments",
  "productHelp.feedbackFailed",
  "composer.errors.remoteAccountNeedsManagement",
];

interface Node {
  [key: string]: unknown;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const node = value as Node;
    return Object.fromEntries(
      Object.keys(node)
        .sort()
        .map((key) => [key, sortKeys(node[key])]),
    );
  }
  return value;
}

function lookup(root: Node, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node as Node | undefined)?.[key], root);
}

function withoutRootKeys(root: Node, keys: readonly string[]): Node {
  const copy = structuredClone(root);
  for (const key of keys) delete copy[key];
  return copy;
}

function without(root: Node, paths: string[]): Node {
  const copy = structuredClone(root);
  for (const path of paths) {
    const keys = path.split(".");
    // Drop the leaf, then any parent the removal leaves empty (a whole new group of keys).
    for (let depth = keys.length; depth > 0; depth--) {
      const parent = (
        depth === 1 ? copy : lookup(copy, keys.slice(0, depth - 1).join("."))
      ) as Node;
      delete parent[keys[depth - 1]];
      if (Object.keys(parent).length > 0) break;
    }
  }
  return copy;
}

describe("Amble i18n overlay", () => {
  it.each(Object.keys(PRE_OVERLAY_HASH))(
    "serves %s strings identical to the pre-overlay catalog",
    async (locale) => {
      await i18n.loadLanguages(locale);
      const bundle = i18n.getResourceBundle(locale, "translation") as Node;
      const isPaseoLocale = locale !== "uk";
      const comparable = withoutRootKeys(
        without(bundle, [
          ...AMBLE_KEYS_NEWER_THAN_PRE_OVERLAY,
          ...(isPaseoLocale ? UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY : []),
        ]),
        Object.keys(BOT_SETTINGS_UI_COPY.en),
      );
      expect(typeof lookup(bundle, "shareIn.title")).toBe("string");
      const hash = createHash("sha256")
        .update(JSON.stringify(sortKeys(comparable)))
        .digest("hex");
      expect(hash).toBe(PRE_OVERLAY_HASH[locale]);
      if (isPaseoLocale) {
        for (const path of UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY) {
          expect(typeof lookup(bundle, path)).toBe("string");
        }
      }
    },
  );

  it("keeps base keys and lets Amble win on conflicts", () => {
    expect(lookup(es as Node, "common.actions.back")).toBe(
      lookup(paseoEs as Node, "common.actions.back"),
    );
    expect(lookup(es as Node, "composer.attachments.addFile")).toBe(
      lookup(esDelta as Node, "composer.attachments.addFile"),
    );
    expect(lookup(paseoEs as Node, "composer.attachments.addFile")).not.toBe(
      lookup(es as Node, "composer.attachments.addFile"),
    );
    expect(lookup(en as Node, "pluginCombobox.empty")).toBe(
      lookup(paseoEn as Node, "pluginCombobox.empty"),
    );
  });

  it("merges nested objects and replaces leaves", () => {
    expect(mergeResources({ a: { b: "1", c: "2" } }, { a: { c: "3", d: "4" } })).toEqual({
      a: { b: "1", c: "3", d: "4" },
    });
  });
});
