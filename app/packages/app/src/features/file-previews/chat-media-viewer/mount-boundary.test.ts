import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rootAppPath = new URL("../../../root-app.tsx", import.meta.url);
const rootLayoutPath = new URL("../../../app/_layout.tsx", import.meta.url);

describe("ChatMediaViewerHost mount boundary", () => {
  it("keeps ChatMediaViewerHost out of root-app.tsx so it stays under RootErrorBoundary and RootProviders", () => {
    const source = readFileSync(rootAppPath, "utf8");
    expect(source).not.toContain("ChatMediaViewerHost");
  });

  it("mounts ChatMediaViewerHost inside RootProviders in app/_layout.tsx", () => {
    const source = readFileSync(rootLayoutPath, "utf8");
    const rootProvidersStart = source.indexOf("<RootProviders>");
    const rootProvidersEnd = source.indexOf("</RootProviders>", rootProvidersStart);
    expect(rootProvidersStart).toBeGreaterThan(-1);
    expect(rootProvidersEnd).toBeGreaterThan(rootProvidersStart);

    const insideRootProviders = source.slice(rootProvidersStart, rootProvidersEnd);
    expect(insideRootProviders).toContain("<ChatMediaViewerHost />");
    expect(insideRootProviders.indexOf("<ChatMediaViewerHost />")).toBeLessThan(
      insideRootProviders.indexOf("<AppLockGate />"),
    );
  });
});
