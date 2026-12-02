import { createMermaidRuntimeLoader } from "./runtime/load-html";

// Electron ships every exported chunk in app-dist and serves it locally, even
// while the selected host or network is unavailable.
export const loadMermaidRuntimeHtml = createMermaidRuntimeLoader(() =>
  import("./runtime/html.gen").then(({ mermaidRuntimeHtml }) => mermaidRuntimeHtml),
);
