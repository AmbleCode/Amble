import { renderOfficeLayout } from "./render.web";
import { layoutHtml } from "./markup";
import { installViewportBridge } from "./viewport-bridge";
import { emptyViewport, type ViewportSnapshot } from "./viewport-state";

const config = JSON.parse(document.getElementById("layout-config")!.textContent!) as {
  bytes: string;
  format: string;
  slide: number;
  zoom: number | null;
  sourceId: string;
  viewport?: ViewportSnapshot;
};
const bytes = Uint8Array.from(atob(config.bytes), (character) => character.charCodeAt(0));
const bridge = (
  globalThis as typeof globalThis & {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
).ReactNativeWebView;
const notify = bridge?.postMessage.bind(bridge);
void renderOfficeLayout(bytes, config.format, config.slide).then(
  (result) => {
    const scale =
      config.viewport?.zoom ??
      config.zoom ??
      Math.max(0.01, Math.min(1, innerWidth / result.width));
    const html = layoutHtml(result.body, scale, result.width);
    // The trusted runtime is the only script admitted; generated document nodes remain inert.
    const parsed = new DOMParser().parseFromString(html, "text/html");
    for (const style of parsed.querySelectorAll("style")) document.head.append(style);
    document.body.replaceChildren(...parsed.body.childNodes);
    document.body.dataset.ready = "true";
    installViewportBridge({
      sourceId: config.sourceId,
      viewport: config.viewport ?? { ...emptyViewport(), zoom: config.zoom },
      width: result.width,
    });
    notify?.(
      JSON.stringify({
        type: "layout.ready",
        sourceId: config.sourceId,
        scale,
        pages: result.pages,
        partial: result.partial,
      }),
    );
    return undefined;
  },
  () => {
    document.body.textContent =
      "Layout view is unavailable. Choose Reading to view this document's text.";
    notify?.(JSON.stringify({ type: "layout.failed", sourceId: config.sourceId }));
    return undefined;
  },
);
