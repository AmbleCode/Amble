/**
 * Bundled card artwork for the curated skill marketplace.
 *
 * The PNGs are rendered from the SVG sources in `./thumbnails/svg` at 800x500.
 * They are presentation only: they carry no listing, install or trust data.
 */
import brandCopywriter from "./thumbnails/brand-copywriter.png";
import documentBuilder from "./thumbnails/document-builder.png";
import gameDesign from "./thumbnails/game-design.png";
import imageStudio from "./thumbnails/image-studio.png";
import mcpBuilder from "./thumbnails/mcp-builder.png";
import researchBrief from "./thumbnails/research-brief.png";
import slideStoryteller from "./thumbnails/slide-storyteller.png";
import spreadsheetAnalyst from "./thumbnails/spreadsheet-analyst.png";
import webDesign from "./thumbnails/web-design.png";
import webappTester from "./thumbnails/webapp-tester.png";

// Metro returns an asset module number; Vite (browser tests) returns a URL string.
const thumbnails: Record<string, number | string> = {
  "brand-copywriter": brandCopywriter,
  "document-builder": documentBuilder,
  "game-design": gameDesign,
  "image-studio": imageStudio,
  "mcp-builder": mcpBuilder,
  "research-brief": researchBrief,
  "slide-storyteller": slideStoryteller,
  "spreadsheet-analyst": spreadsheetAnalyst,
  "web-design": webDesign,
  "webapp-tester": webappTester,
};

/** A missing entry renders the card's monogram fallback, never a broken image. */
export function skillThumbnailSource(id: string): number | { uri: string } | undefined {
  const thumbnail = thumbnails[id];
  if (thumbnail === undefined) return undefined;
  return typeof thumbnail === "string" ? { uri: thumbnail } : thumbnail;
}
