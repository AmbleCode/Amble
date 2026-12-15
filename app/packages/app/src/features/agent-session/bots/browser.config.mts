import path from "node:path";
import { defineConfig } from "vitest/config";
import base from "../../../../vitest.config.mts";

// Keep the real shared controls, with one React instance in Floating UI.
// Restrict discovery to this feature so unrelated unbuilt readers do not enter it.
const projects = base.test?.projects as Array<{
  test: { name: string; include: string[] };
  [key: string]: unknown;
}>;
const files = [
  "uiux.browser.test.tsx",
  "bot-chat-send.browser.test.tsx",
  "create-bot-schedule.browser.test.tsx",
  "start-composer.browser.test.tsx",
  "conversation-header-controls.browser.test.tsx",
  "conversation-export-control.browser.test.tsx",
  "library-drawer-shots.browser.test.tsx",
  "project-board/panel.browser.test.tsx",
  "sharing/sharing.browser.test.tsx",
  "workspace.browser.test.tsx",
  "bot-dock/settings-pane.browser.test.tsx",
  "check-ins/section.browser.test.tsx",
  "knowledge/teach/section.browser.test.tsx",
  "teach-recorder/controls.browser.test.tsx",
  "teach-recorder/review.browser.test.tsx",
  "check-ins/offer.browser.test.tsx",
  "timeline/offer-row.browser.test.tsx",
  "project-room/room-items.browser.test.tsx",
  "project-room/window-controls.browser.test.tsx",
  "project-room/room-transcript.browser.test.tsx",
  // The workflows page was retired: its Slack association moved to Connections and its
  // schedule rows to the Schedules panel, whose tests replace the old panel suite.
  "connections/slack-association.browser.test.tsx",
  "utility-pages/schedule-controls.browser.test.tsx",
  "sidebar-board.browser.test.tsx",
  "roster-menu/roster-menu.browser.test.tsx",
  "owner-approvals/approvals-panel.browser.test.tsx",
  "owner-approvals/space-grants.browser.test.tsx",
  "extensions/slot.browser.test.tsx",
  "bots-overview/panel.browser.test.tsx",
  "settings-page/page.browser.test.tsx",
  "tasks-reveal.browser.test.tsx",
  "starter-tour/starter-tour.browser.test.tsx",
  "generative-results/cards.browser.test.tsx",
  "hermes/panels.browser.test.tsx",
  "knowledge/cleanup.browser.test.tsx",
  "document-editor.browser.test.tsx",
  "pets/pet-gallery.browser.test.tsx",
  "kit/components/kit.browser.test.tsx",
  "kit/compat/compat.browser.test.tsx",
  "next/frame.browser.test.tsx",
  "next/bots-list.browser.test.tsx",
  "next/bot-grid.browser.test.tsx",
  "next/chat.browser.test.tsx",
  "next/bot-panel.browser.test.tsx",
  "next/needs-you.browser.test.tsx",
  "next/routines.browser.test.tsx",
  "next/upkeep.browser.test.tsx",
  "next/apps.browser.test.tsx",
  "next/tool-review.browser.test.tsx",
  "next/knowledge.browser.test.tsx",
  "next/linked-chat.browser.test.tsx",
  "next/projects.browser.test.tsx",
  "next/quick-actions.browser.test.tsx",
  "next/spaces.browser.test.tsx",
  "next/backups.browser.test.tsx",
  "next/responsibilities-place.browser.test.tsx",
  "next/activity.browser.test.tsx",
  "next/chats.browser.test.tsx",
  "next/amble-tools.browser.test.tsx",
  "next/host-sync.browser.test.tsx",
];
export default defineConfig({
  ...base,
  plugins: [
    ...(base.plugins ?? []),
    {
      name: "chords-expo-import-meta-web",
      enforce: "pre",
      transform(source, id) {
        if (!id.split("?")[0].replaceAll("\\", "/").endsWith("/expo/src/winter/runtime.ts")) return;
        // Preserve Expo's registry; translate its Metro require for the Vite browser.
        return {
          code:
            "import { ImportMetaRegistry } from './ImportMetaRegistry';\n" +
            source.replace(
              "require('./ImportMetaRegistry').ImportMetaRegistry",
              "ImportMetaRegistry",
            ),
          map: null,
        };
      },
    },
  ],
  resolve: {
    ...base.resolve,
    alias: [
      {
        find: /^expo-modules-core$/,
        replacement: path.resolve(
          __dirname,
          "../../../../../../node_modules/expo-modules-core/src/index.ts",
        ),
      },
      ...((base.resolve?.alias as Array<{ find: string | RegExp; replacement: string }>) ?? []),
    ],
  },
  cacheDir: path.resolve(__dirname, "../../../../../../../output/opendots-20261018/vite-cache"),
  optimizeDeps: {
    ...base.optimizeDeps,
    // The real composer imports screen boundaries mocked by the fixture. Do not
    // scan unrelated routes ahead of time; allow runtime dependency discovery.
    entries: [],
    noDiscovery: false,
    exclude: [...(base.optimizeDeps?.exclude ?? [])],
    // The base config already pre-bundles its own dependencies; add only what these tests
    // import beyond them, so Vite never re-optimises (and reloads the page) mid-run.
    include: [
      ...(base.optimizeDeps?.include ?? []),
      "react",
      "react-dom/client",
      "lucide-react",
      "@floating-ui/react-native",
      "@tiptap/react",
      "@gorhom/portal",
      "expo/fetch",
    ],
  },
  test: {
    ...base.test,
    projects: projects
      .filter((project) => project.test.name === "browser")
      .map((project) =>
        Object.assign({}, project, {
          test: {
            ...project.test,
            include: files.map((file) => `src/features/agent-session/bots/${file}`),
          },
        }),
      ),
  },
});
