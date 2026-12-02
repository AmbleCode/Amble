import { expect, test } from "vitest";
import { resolvePreviewTargetName } from "./metadata";

const context = { serverId: "mac", workspaceId: "app" };
const remote = { ...context, scriptName: "cooperative-app" };

test("saved display names and scoped service names survive private browser retirement", () => {
  expect(resolvePreviewTargetName({ previewTargetName: " Mobile preview " }, context)).toBe(
    "Mobile preview",
  );
  expect(resolvePreviewTargetName({ ambleView: "studio", remoteStudio: remote }, context)).toBe(
    "cooperative-app",
  );
  expect(
    resolvePreviewTargetName(
      { ambleView: "studio", previewTargetName: "", remoteStudio: remote },
      context,
    ),
  ).toBe("cooperative-app");
  expect(
    resolvePreviewTargetName(
      { ambleView: "studio", remoteStudio: remote },
      context,
      "Harbor Kitchen",
    ),
  ).toBe("Harbor Kitchen");
  expect(
    resolvePreviewTargetName({ previewTargetName: "Mobile preview" }, context, "Harbor Kitchen"),
  ).toBe("Mobile preview");
});

test("a foreign target or URL alone does not identify this workspace's private app", () => {
  for (const remoteStudio of [
    { ...remote, serverId: "foreign" },
    { ...remote, workspaceId: "foreign" },
    { ...remote, scriptName: " " },
    null,
    [],
  ])
    expect(resolvePreviewTargetName({ ambleView: "studio", remoteStudio }, context)).toBeNull();
  expect(resolvePreviewTargetName({ remoteStudio: remote }, context)).toBeNull();
  expect(
    resolvePreviewTargetName({ ambleView: "studio", serviceUrl: "https://example.com" }, context),
  ).toBeNull();
  expect(resolvePreviewTargetName(undefined, context)).toBeNull();
});

test("display metadata remains bounded", () => {
  expect(resolvePreviewTargetName({ previewTargetName: "a".repeat(100) }, context)?.length).toBe(
    80,
  );
  expect(
    resolvePreviewTargetName(
      { ambleView: "studio", remoteStudio: { ...remote, scriptName: "b".repeat(100) } },
      context,
    )?.length,
  ).toBe(80);
});
