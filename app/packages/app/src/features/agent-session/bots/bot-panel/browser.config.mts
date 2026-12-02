import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import dots from "../browser.config.mts";

// Extends the Chords dots browser config (aliases, pre-bundled dependencies, one React instance
// for Floating UI) and narrows discovery to the Bot panel capture test.
const files = ["bot-panel.browser.test.tsx"];
interface Project {
  test: { include: string[]; browser?: Record<string, unknown> };
  [key: string]: unknown;
}
const projects = dots.test?.projects as Project[];

export default defineConfig({
  ...dots,
  // A private cache: the shared one can hold stale pre-bundles from other sessions.
  cacheDir: "C:/work/chords-bot-panel-vite-cache",
  optimizeDeps: {
    ...dots.optimizeDeps,
    // The Earlier conversations menu pulls in the portal host; discovering it mid-run reloads
    // the page and hangs the capture test.
    include: [...(dots.optimizeDeps?.include ?? []), "@gorhom/portal"],
  },
  test: {
    ...dots.test,
    projects: projects.map((project) =>
      Object.assign({}, project, {
        test: {
          ...project.test,
          include: files.map((file) => `src/features/agent-session/bots/bot-panel/${file}`),
          browser: {
            ...project.test.browser,
            // A window larger than every capture, so vitest does not scale the page down, and
            // a 2x pixel ratio so the PNGs are sharp enough to review text and hairlines.
            provider: playwright({
              contextOptions: { deviceScaleFactor: 2, viewport: { width: 1600, height: 2600 } },
            }),
            viewport: { width: 1600, height: 2600 },
          },
        },
      }),
    ),
  },
});
