import { expect, test, vi } from "vitest";
import { panelResourceKey } from "@/panels/panel-manifest";

const installed = vi.hoisted(() => ({ value: true }));
vi.mock("./vscodium-availability", () => ({
  isVscodiumIdeInstalled: () => installed.value,
}));

import { isIdeEditablePath, shouldOpenWorkspaceFileInIde } from "./vscodium-routing";

test.each(["src/app.ts", "README", "Dockerfile", "src/config.json", ".gitignore"])(
  "%s opens in the IDE",
  (path) => {
    expect(isIdeEditablePath(path)).toBe(true);
  },
);

test.each([
  "README.md",
  "page.html",
  "docs/guide.pdf",
  "assets/logo.png",
  "clip.mp4",
  "voice.mp3",
  "book.epub",
])("%s keeps its existing Amble reader", (path) => {
  expect(isIdeEditablePath(path)).toBe(false);
});

test("routing requires the installed page and a local workspace file", () => {
  installed.value = true;
  expect(shouldOpenWorkspaceFileInIde({ path: "src/app.ts" })).toBe(true);
  expect(
    shouldOpenWorkspaceFileInIde({
      path: "notes.md",
      artifact: { authority: "upload", fileName: "notes.md", mimeType: "text/markdown" },
    }),
  ).toBe(false);
  expect(shouldOpenWorkspaceFileInIde({ path: "src/app.ts" }, { isLocalWorkspace: false })).toBe(
    false,
  );
  installed.value = false;
  expect(shouldOpenWorkspaceFileInIde({ path: "src/app.ts" })).toBe(false);
});

test("one IDE page per workspace regardless of the requested file", () => {
  expect(panelResourceKey({ kind: "vscodium", initialFile: { path: "src/other.ts" } })).toBe(
    panelResourceKey({ kind: "vscodium" }),
  );
});
