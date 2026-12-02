// Lightweight pure rendering policies, shared by document families; no UI or layout-engine import.
export { rasterPixels, rasterMime } from "../layout/image-budget";
export { offlineCss, sanitizeLayout, layoutHtml, LAYOUT_CSP } from "../layout/markup";
export { safeSvg, svgViewport } from "../layout/svg";
export { parseOfficeXml as parseBoundedRenderXml } from "../xml";
export { LAYOUT_LIMITS as DOCUMENT_RENDER_LIMITS } from "../layout/package";
