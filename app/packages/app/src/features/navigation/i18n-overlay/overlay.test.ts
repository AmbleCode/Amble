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
// Re-pinned 2026-12-09 on the 0.2.5 integration tree after comparing the served bundles key by key
// with the previous pin (every locale matched it exactly). The only differences outside the
// excluded additions below are reviewed wording: the service-URL setting now says "Open link"
// and covers links that open a new window, the access-token error names what will not work, the
// Play and App Store tool hints were reworded, and the tool-finished message is shorter. The
// one removal, serviceConnections.hints.remoteSignIn, moved to serviceConnections.remoteSignIn.
// Re-pinned 2026-12-09 (recorded decision, not a waiver): en changed because chatHistory.open now reads
// "Open chat history attachment" (lengthened on purpose with the e2e green-up). The setup-row rewording
// from #114 was reverted in every base locale, so fr and the others keep their earlier pins.
// Re-pinned 2026-12-10 for the removed "Choose app" step of conversation import (owner request):
// only that step's strings changed.
// Re-pinned for the Quick Access bar strings (2026-12-10).
// English re-pinned 2026-12-12 for one intended change: the Quick Access row reads "New" again, not
// "New Chat". Restoring the old words reproduces the previous hash exactly.
// Re-pinned 2026-12-12 for all ten locales: Compact now was removed from the context window
// details (owner request). Only the seven control strings of that button were deleted.
// Re-pinned 2026-12-13 for every locale but uk: the New workspace screen heading says "New workspace"
// again instead of "New" (owner request). Only newWorkspace.title changed.
const PRE_OVERLAY_HASH: Record<string, string> = {
  ar: "c25df5bb0039d5189cec5fce2f7e5c936fa83916880b0fb3e4f9516793dfc437",
  en: "1eefb3c3c2a2dcb386de79a30117fa751ef88f152f10fcbb6457870185ade5a2",
  es: "706e03ce353440a8122933b825e56472003fae8022ea22ca38ae0be6d8672670",
  fr: "5af5947845fd3867fca02f390cea0ba1edca9dcd81661aa57f740aa75f0ef96b",
  ja: "c2012505b1aa0923af93ab9993418aa65b14dd5e482f5637d24c41a265cda2c4",
  ko: "45ff60d6ba5dc2217605a7693fd82462ed42ce959965262c15246e0cff00da00",
  "pt-BR": "c0a0cc6e0b4c26af184961cacac2c47c073d27e2e528bad9c68f215577a9612d",
  ru: "4dcc6f7303c1c9339b4b3c3e4524aa28f1117b4b54ebc7ef0c7a1641880a172e",
  "zh-CN": "6fd38c401c81ccb4a273a65ad5de319887b86500e4327a85c22a6222d19e91dc",
  uk: "7798bd5502dcaae04517e140f68ba60481e4d53b48041abbf1d567aa88bb62a9",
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
  // Messages waiting on the computer: the queue kept by the host.
  "heldQueue",
  "voicePreview",
  "appBadge",
  "desktopKeyBar",
  "shareIn",
  "documentTools",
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
  "agentProtections",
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
  // Added with the 0.2.5 integration: Amble Cloud usage, the recovered-database notice, browser agent
  // access, the recent-workspace switcher, remote sign-in help, the Play/App Store tool requirement
  // messages and a few single labels. Reviewed additions; no existing string was lost.
  "cloudUsage",
  "recoveredDatabase",
  "browserAgentAccess",
  "workspaceSwitcher",
  "panels.renderError",
  "sidebarCallout.olderRelayDevice",
  "serviceConnections.remoteSignIn",
  "serviceConnections.tokenSetup.advanced",
  "settings.plugins.gallery.actions.autoUpdate",
  "settings.shortcuts.help.switchRecentWorkspace",
  "settings.shortcuts.help.switchRecentWorkspaceReverse",
  "composer.attachments.attachPluginSource",
  "sidebar.workspace.actions.markAsRead",
  "sidebar.workspace.actions.markAsUnread",
  "storePublishTools.toolkit.messages.needMacSigning",
  "storePublishTools.toolkit.messages.needPlayKey",
  "storePublishTools.toolkit.messages.needAppStoreKey",
  "storePublishTools.toolkit.messages.needSigningRepo",
  "storePublishTools.toolkit.messages.needMatchPassword",
  "storePublishTools.toolkit.messages.needIdentity",
  "storePublishTools.toolkit.messages.needIdentityNextStep",
  "storePublishTools.toolkit.messages.needNewerClient",
  "storePublishTools.toolkit.messages.needAndroidBundle",
  "storePublishTools.toolkit.messages.needIosArtifact",
  "storePublishTools.toolkit.messages.needCapturesForFraming",
  "storePublishTools.toolkit.messages.needFramingOutput",
  "storePublishTools.toolkit.messages.needMacForCapture",
  "storePublishTools.toolkit.messages.needIosProject",
  "storePublishTools.toolkit.messages.needSnapfile",
  "storePublishTools.toolkit.messages.needAndroidProject",
  "storePublishTools.toolkit.messages.needScreengrabfile",
  "storePublishTools.toolkit.messages.needImageMagick",
  "storePublishTools.toolkit.messages.needXcode",
  "storePublishTools.toolkit.messages.needAndroidDevice",
  "storePublishTools.toolkit.messages.needAppleSession",
  "storePublishTools.toolkit.messages.needProjectForUiTest",
  "storePublishTools.toolkit.messages.needProjectForInstrumentation",
  "storePublishTools.toolkit.messages.consentSaved",
  "storePublishTools.toolkit.messages.consentStale",
  // Added with the prompt before a computer's plugin code runs in the app (new groups only).
  "settings.plugins.clientExecution",
  "settings.general.pluginExecutionBypass",
  // Added with the New / Legacy choice for the Bots layout.
  "settings.general.botsLayout",
  // Added with live dictation, the pills position setting and the dependency alert reasons.
  "dependencyAlerts",
  "message.dictation.liveStarted",
  "message.dictation.liveDone",
  "message.dictation.liveDone_one",
  "message.dictation.liveDone_few",
  "message.dictation.liveDone_many",
  "message.dictation.liveDone_other",
  "message.dictation.liveFailedKept",
  "settings.appearance.layout.pillsPosition",
  "settings.appearance.layout.pillsPositionHint",
  "settings.appearance.layout.pillsPositionBottom",
  "settings.appearance.layout.pillsPositionTop",
  "storePublish.prereq.moreDetail",
  "storePublish.prereq.lessDetail",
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

  it.each([
    ["ar", "مساحة عمل جديدة"],
    ["en", "New workspace"],
    ["es", "Nuevo espacio de trabajo"],
    ["fr", "Nouvel espace de travail"],
    ["ja", "新しいワークスペース"],
    ["ko", "새 워크스페이스"],
    ["pt-BR", "Novo workspace"],
    ["ru", "Новое рабочее пространство"],
    ["uk", "Новий робочий простір"],
    ["zh-CN", "新建工作区"],
  ])("heads the %s New workspace screen with its full name", async (locale, heading) => {
    await i18n.loadLanguages(locale);
    expect(i18n.getResource(locale, "translation", "newWorkspace.title")).toBe(heading);
  });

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
