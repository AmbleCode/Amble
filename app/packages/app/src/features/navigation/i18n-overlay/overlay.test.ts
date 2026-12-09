import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { en as paseoEn } from "@/i18n/resources/en";
import { es as paseoEs } from "@/i18n/resources/es";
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
// Re-pinned 2026-12-04 for the 0.2.4 release tree (`2001ec63`): Paseo 0.19.0-beta.1's base
// catalogs add the queue, devices, browser-profile, script-tunnel and plugin-scorecard strings,
// and Amble's overlay carries the matching translations. Each locale had also accrued stale
// duplicates the release no longer serves from the overlay (composer.attachments
// editQueuedMessage/sendQueuedMessageNow now come from workspace-chrome; pairing.direct.advanced
// and workspace.scripts chooseUrl/routes no longer have a caller), so those were dropped and
// every locale now has the same key set as English.
// Re-pinned 2026-12-05 after removing the last Bot/Bot wording from the ja and zh-CN help
// categories (both now say Bots) and adding the Files-tab office, Apple, spreadsheet and e-book
// reader labels. Those four new leaves are excluded below as newer Amble keys. The en and other
// locale pins also refreshed the drift that was already present on origin/main; the served text
// differs only by the reviewed additions and the two category labels above.
// Re-pinned 2026-12-06 on the merged 0.2.4 tree for en, ja and zh-CN: the served text now also
// carries the computer-control, Bots and help-center wording from the confinement and known-issue
// areas, on top of the reviewed changes above. Every other locale kept its pin.
// Re-pinned 2026-12-07 for all ten locales after comparing the served bundles key by key with
// main. Every locale removes the same 60 strings (the curated skill marketplace, Workspace tools,
// failure responsibility and preview feedback screens) and adds the same 29 (search inside file
// contents and multi-file selection). No remaining string changed.
// Re-pinned after restoring workspace.menu.workspaceTools and workspace.tools in all ten locales.
// Re-pinned 2026-12-08 after comparing the served bundles key by key with `818bbdefa`, which
// reproduces all ten previous hashes. Every locale adds the same 39 strings (workspace switcher,
// recovered database notice, browser agent access, remote sign-in and a few single labels),
// removes the unused `serviceConnections.hints.remoteSignIn` and rewords
// `serviceConnections.tokenSetup.invalid`. Each translation was read against the English text and
// its placeholders match. No other string changed.
const PRE_OVERLAY_HASH: Record<string, string> = {
  ar: "fa20f4d1ec95b369f82f5d539e2021c2672c01ba3c369f6f3ce15d86672e49c0",
  en: "6bf9467d5e07dbaa27972e5d4e99032bf49b1ef798e3eb3141b3910f3494d9a8",
  es: "798ce74e1779a52cccc6e70ede5d73e2ea2bb02e6af7bb5fe6016f7f1cf41e7d",
  fr: "544048644ff194c1cfe744022f8e7963331844ba66d934bddcbcb57f299b54dd",
  ja: "0bdaf1e63ad8c1ae7bfcfd153d643ba8ca0bc0d97c3e3b31f65c12ae7eb02f58",
  ko: "e395727c56320230ca780cb5a22a08741695717f6db50fa4d630b82034bf83e8",
  "pt-BR": "c4510392c29aa01f02914bdf924d5d2edaad17824088863d04ab34c4e8f0418a",
  ru: "63e8d1dfe7eb8bbda5a551f04a8ba76e26e818839f2310f63c6e741d26697b66",
  "zh-CN": "97900366a3a721e1461e63581fd21fab6f77ede69eaeb2587ead4bad25154be7",
  uk: "c740bb12c374bfe5a419bf2a5644e7d99518490b1efc3adb8bc822c470c4564d",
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
  "desktopKeyBar",
  "shareIn",
  "botsHeadings",
  "replySpeed",
  "connectionUsage",
  "modelCatalogue",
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
  "waiting",
  "sidebar.sections.waiting",
  "sendLater",
  "composer.clientCommands.sendLater",
  "productHelp.developerNoteTitle",
  "productHelp.developerNote",
  "productHelp.sendComments",
  "productHelp.feedbackFailed",
  // Added with the Files-tab office, Apple, spreadsheet and e-book readers.
  "panels.file.filePanels.builtin.office",
  "panels.file.filePanels.builtin.apple",
  "panels.file.filePanels.builtin.spreadsheet",
  "panels.file.filePanels.builtin.ebook",
  // Added with the Files-tab archive reader panel.
  "panels.file.filePanels.builtin.archive",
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
      const comparable = without(bundle, [
        ...AMBLE_KEYS_NEWER_THAN_PRE_OVERLAY,
        ...(isPaseoLocale ? UPSTREAM_KEYS_NEWER_THAN_PRE_OVERLAY : []),
      ]);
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
