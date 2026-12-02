import { createMermaidRuntimeLoader } from "./runtime/load-html";

// The document embeds the whole Mermaid runtime, about 3.6 MB. Inlining it in the
// browser's initial bundle pushed the web export over Cloudflare's 25 MiB
// per-asset ceiling, so the browser loads it as its own chunk on first diagram,
// the way the Electron overlay already does. Every caller awaits this and
// reports a load failure, so a chunk that never arrives degrades to that instead
// of blocking the app shell. `_headers` sends `Cache-Control: no-store`, so the
// chunk is fetched per session either way; inline made every session pay for it.
export const loadMermaidRuntimeHtml = createMermaidRuntimeLoader(() =>
  import("./runtime/html.gen").then(({ mermaidRuntimeHtml }) => mermaidRuntimeHtml),
);
