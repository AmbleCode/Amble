// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { describe, expect, it } from "vitest";
import { mermaidRuntimeHtml } from "./html.gen";

function installedVersion(packageName: string): string {
  const manifest = findPackageJSON(packageName, import.meta.url);
  if (!manifest) throw new Error("Cannot locate the installed package manifest for " + packageName);
  return JSON.parse(readFileSync(manifest, "utf8")).version as string;
}

describe("Mermaid runtime document", () => {
  /**
   * The renderer ships as a committed bundle, so npm audit cannot see its Mermaid or
   * DOMPurify copy. Rebuilding after either version moves is required; this fails when the
   * committed bundle is stale, including after a dependency bump that skipped the rebuild.
   */
  it("bundles the installed Mermaid and DOMPurify versions", () => {
    expect(mermaidRuntimeHtml).toContain(`"${installedVersion("mermaid")}"`);
    expect(mermaidRuntimeHtml).toContain(`DOMPurify ${installedVersion("dompurify")}`);
  });

  it("ships a closed network policy", () => {
    expect(mermaidRuntimeHtml).toContain("default-src 'none'");
    expect(mermaidRuntimeHtml).toContain("connect-src 'none'");
    expect(mermaidRuntimeHtml).toContain("img-src data: blob:");
    expect(mermaidRuntimeHtml).toContain("font-src 'none'");
    expect(mermaidRuntimeHtml).toContain("frame-src 'none'");
  });
});
