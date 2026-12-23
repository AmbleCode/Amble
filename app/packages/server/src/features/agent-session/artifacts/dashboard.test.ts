import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dashboardContent, parseDashboardJson } from "@getpaseo/protocol/artifact-dashboard";
import type { ArtifactsAction } from "@getpaseo/protocol/artifacts";
import { withoutDashboards } from "../../workspaces/workspace-management/session.js";
import { createArtifactsService } from "./index.js";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

const JSON_BLOCKS = JSON.stringify({
  blocks: [
    {
      component: "show_metrics",
      value: {
        title: "Week",
        basis: "given",
        metrics: [{ label: "Sales", value: "12" }],
      },
    },
  ],
});

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-dashboard-"));
  homes.push(home);
  const service = createArtifactsService({ hostHome: home });
  let sequence = 0;
  const request = (action: ArtifactsAction) =>
    service.handle({ requestId: `request-${++sequence}`, action }, { assertDeveloper: () => {} });
  return { home, request };
}

describe("dashboard artifacts", () => {
  it("accepts known blocks and says why it refuses others", () => {
    expect(parseDashboardJson(JSON_BLOCKS)).toHaveLength(1);
    expect(parseDashboardJson("{}")).toContain("1 to 12 blocks");
    expect(parseDashboardJson('{"blocks":[{"component":"show_form","value":{}}]}')).toContain(
      "Block 1",
    );
  });

  it("reads as a dashboard while the file keeps a kind older computers know", async () => {
    const { home, request } = setup();
    const content = dashboardContent(JSON_BLOCKS);
    const published = await request({ op: "publish", kind: "dashboard", title: "Week", content });
    expect(published).toMatchObject({ kind: "published", artifact: { kind: "dashboard" } });
    const stored = readFileSync(path.join(home, "artifacts", "state.json"), "utf8");
    expect(JSON.parse(stored).artifacts[0].kind).toBe("markdown");

    const list = await request({ op: "list", kind: "dashboard" });
    expect(list).toMatchObject({ kind: "list", artifacts: [{ kind: "dashboard" }] });
    expect(withoutDashboards(list)).toMatchObject({ kind: "list", artifacts: [] });
    const id = published.kind === "published" ? published.artifact.id : "";
    expect(withoutDashboards(await request({ op: "get", artifactId: id }))).toMatchObject({
      code: "ARTIFACTS_NOT_FOUND",
    });
    // The kind is fixed at the first version.
    expect(
      await request({
        op: "publish",
        kind: "markdown",
        artifactId: id,
        title: "Week",
        content: "# Plain",
      }),
    ).toMatchObject({ code: "ARTIFACTS_INVALID" });
    expect(
      await request({ op: "publish", kind: "dashboard", title: "Bad", content: "# Plain" }),
    ).toMatchObject({ code: "ARTIFACTS_INVALID" });
  });
});
