import type { PreviewAccessState } from "@getpaseo/protocol/preview-access";
import { expect, it, vi } from "vitest";
import { readSharedAccess } from "./shared-inventory-access";

const target = (scriptName: string) => ({ workspaceId: "project", scriptName });
const grant = (scriptName: string) => ({
  ...target(scriptName),
  id: scriptName,
  label: "Lee’s iPad",
  launchPolicy: "attach-only" as const,
  desktopAccess: false,
});
const state: PreviewAccessState = {
  remotePreview: true,
  targets: [
    { ...target("unused"), title: "Never shared", available: true },
    { ...target("web"), title: "Storefront", available: true },
  ],
  nativeTargets: [{ ...target("ios"), title: "iOS Simulator", projectId: "p", targetId: "t" }],
  devices: ["web", "ios", "video", "gone"].map(grant),
  selections: [],
  streamSources: [],
};

it("lists enrolled grants and uses the host’s title and content kind", async () => {
  const read = vi.fn(async () => [
    { ...target("video"), addonId: "video-editor", kind: "video", title: "Walkthrough", bytes: 1 },
    {
      ...target("unused-video"),
      addonId: "video-editor",
      kind: "video",
      title: "Never shared",
      bytes: 1,
    },
  ]);
  const result = await readSharedAccess(state, read);
  expect(read).toHaveBeenCalledExactlyOnceWith("project");
  expect(result.rows.map(({ kind, title }) => [kind, title])).toEqual([
    ["preview", "Storefront"],
    ["preview", "iOS Simulator"],
    ["video", "Walkthrough"],
    ["item", undefined],
  ]);
});

it("preserves revocable grants if add-on metadata fails", async () => {
  const { rows, partial } = await readSharedAccess(state, async () => {
    throw new Error("offline");
  });
  expect(partial).toBe(true);
  expect(rows.map(({ device }) => device.id)).toEqual(["web", "ios", "video", "gone"]);
});
