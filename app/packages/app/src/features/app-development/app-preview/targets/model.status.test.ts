import { expect, test } from "vitest";
import { WorkspaceScriptPayloadSchema } from "@getpaseo/protocol/messages";
import { describeSelectedPreview, type SavedPreviewSets } from "./model";

const scripts = [
  WorkspaceScriptPayloadSchema.parse({
    scriptName: "preview",
    type: "service",
    hostname: "localhost",
    port: 4000,
    lifecycle: "running",
    health: "healthy",
  }),
  WorkspaceScriptPayloadSchema.parse({
    scriptName: "mobile",
    type: "service",
    hostname: "localhost",
    port: 4001,
    lifecycle: "stopped",
    health: null,
  }),
];

const saved: SavedPreviewSets = {
  selectedSetId: "mobile-set",
  sets: [
    {
      id: "preview-set",
      name: "Preview",
      targets: [
        { id: "desktop", name: "Desktop", scriptName: "preview", viewport: { mode: "responsive" } },
      ],
    },
    {
      id: "mobile-set",
      name: "Phone",
      targets: [
        { id: "phone", name: "Phone", scriptName: "mobile", viewport: { mode: "responsive" } },
      ],
    },
  ],
};

test("Guided readiness follows the selected preview set rather than the preferred service", () => {
  expect(describeSelectedPreview(scripts, saved, true)).toBe("mobile · Stopped");
  expect(describeSelectedPreview(scripts, { ...saved, selectedSetId: "preview-set" }, true)).toBe(
    "preview · Ready",
  );
  expect(describeSelectedPreview(scripts, saved, false)).toBe("Computer offline");
});

test("a set with different app services reports partial readiness without claiming all are ready", () => {
  const mixed: SavedPreviewSets = {
    selectedSetId: "mixed",
    sets: [
      {
        id: "mixed",
        name: "Desktop & phone",
        targets: [
          {
            id: "desktop",
            name: "Desktop",
            scriptName: "preview",
            viewport: { mode: "responsive" },
          },
          { id: "phone", name: "Phone", scriptName: "mobile", viewport: { mode: "responsive" } },
        ],
      },
    ],
  };
  expect(describeSelectedPreview(scripts, mixed, true)).toBe("Desktop & phone · 1 of 2 ready");
});
