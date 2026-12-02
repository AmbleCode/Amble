import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ArtifactsAction, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import {
  ArtifactsStore,
  createArtifactsService,
  type ArtifactsAuthority,
} from "./index.js";

const homes: string[] = [];

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

interface Fixture {
  home: string;
  request(action: ArtifactsAction): Promise<ArtifactsResult>;
  deny(): void;
}

function fixture(options: { corrupt?: boolean } = {}): Fixture {
  const home = mkdtempSync(path.join(tmpdir(), "amble-artifacts-"));
  homes.push(home);
  if (options.corrupt) {
    const file = path.join(home, "artifacts", "state.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "{not json", "utf8");
  }
  const store = options.corrupt
    ? undefined
    : new ArtifactsStore(home, {
        limits: {
          maxArtifacts: 2,
          maxVersionsPerArtifact: 3,
          maxContentBytes: 64,
          maxStateBytes: 32 * 1024,
        },
      });
  const service = createArtifactsService({
    hostHome: home,
    ...(store ? { store } : {}),
    now: () => new Date("2026-11-15T12:00:00.000Z"),
  });
  let allowed = true;
  const authority: ArtifactsAuthority = {
    assertDeveloper: () => {
      if (!allowed) throw new Error("denied");
    },
  };
  let sequence = 0;
  return {
    home,
    request: (action) =>
      service.handle({ requestId: `request-${++sequence}`, action }, authority),
    deny: () => {
      allowed = false;
    },
  };
}

function published(result: ArtifactsResult) {
  if (result.kind !== "published") throw new Error(JSON.stringify(result));
  return result;
}

function action(
  content: string,
  extra: Partial<Extract<ArtifactsAction, { op: "publish" }>> = {},
): ArtifactsAction {
  return { op: "publish", kind: "markdown", title: "Report", content, ...extra };
}

describe("artifact service", () => {
  it("publishes a first version", async () => {
    const f = fixture();
    const first = published(await f.request(action("# First")));
    expect(first.deduped).toBe(false);
    expect(first.artifact).toMatchObject({ versionCount: 1, currentVersion: 1 });
    expect(first.version).toMatchObject({ version: 1, content: "# First" });
  });

  it("does not add a version for identical current content", async () => {
    const f = fixture();
    const first = published(await f.request(action("# First")));
    const duplicate = published(
      await f.request(action("# First", { artifactId: first.artifact.id })),
    );
    expect(duplicate.deduped).toBe(true);
    expect(duplicate.version.id).toBe(first.version.id);
    expect(duplicate.artifact.updatedAt).toBe(first.artifact.updatedAt);
  });

  it("adds a version and returns a requested older version", async () => {
    const f = fixture();
    const first = published(await f.request(action("one")));
    const second = published(
      await f.request(action("two", { artifactId: first.artifact.id })),
    );
    expect(second.version.version).toBe(2);

    const older = await f.request({
      op: "get",
      artifactId: first.artifact.id,
      versionId: first.version.id,
    });
    expect(older).toMatchObject({
      kind: "artifact",
      version: { version: 1, content: "one" },
    });
    expect(older.kind === "artifact" && older.versions?.map((entry) => entry.version)).toEqual([
      1, 2,
    ]);
  });

  it("rejects a stale expected version", async () => {
    const f = fixture();
    const first = published(await f.request(action("one")));
    await f.request(action("two", { artifactId: first.artifact.id }));
    const stale = await f.request(
      action("three", {
        artifactId: first.artifact.id,
        expectedVersionId: first.version.id,
      }),
    );
    expect(stale).toMatchObject({ kind: "error", code: "ARTIFACTS_CONFLICT" });
  });

  it("filters by kind and archive state", async () => {
    const f = fixture();
    const report = published(await f.request(action("doc")));
    await f.request({
      op: "publish",
      kind: "diagram",
      title: "Flow",
      content: "graph TD; A-->B",
    });
    await f.request({ op: "archive", artifactId: report.artifact.id, archived: true });

    const visible = await f.request({ op: "list" });
    expect(visible.kind === "list" && visible.artifacts.map((entry) => entry.title)).toEqual([
      "Flow",
    ]);
    const all = await f.request({ op: "list", includeArchived: true });
    expect(all.kind === "list" && all.artifacts).toHaveLength(2);
    const diagrams = await f.request({ op: "list", kind: "diagram" });
    expect(diagrams.kind === "list" && diagrams.artifacts.map((entry) => entry.kind)).toEqual([
      "diagram",
    ]);
  });

  it("refuses publishing into an archived artifact until it is restored", async () => {
    const f = fixture();
    const first = published(await f.request(action("one")));
    await f.request({ op: "archive", artifactId: first.artifact.id, archived: true });

    expect(
      await f.request(action("two", { artifactId: first.artifact.id })),
    ).toMatchObject({ kind: "error", code: "ARTIFACTS_INVALID" });

    const restored = await f.request({
      op: "archive",
      artifactId: first.artifact.id,
      archived: false,
    });
    expect(restored).toMatchObject({ kind: "archived", artifact: { archivedAt: null } });
    expect(
      published(await f.request(action("two", { artifactId: first.artifact.id }))).version
        .version,
    ).toBe(2);
  });

  it("deletes an artifact with its versions", async () => {
    const f = fixture();
    const first = published(await f.request(action("one")));
    expect(await f.request({ op: "delete", artifactId: first.artifact.id })).toMatchObject({
      kind: "deleted",
      artifactId: first.artifact.id,
    });
    expect(await f.request({ op: "get", artifactId: first.artifact.id })).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_NOT_FOUND",
    });
  });

  it("enforces version, artifact and content limits with typed failures", async () => {
    const f = fixture();
    const first = published(await f.request(action("one")));
    published(await f.request(action("two", { artifactId: first.artifact.id })));
    published(await f.request(action("three", { artifactId: first.artifact.id })));

    expect(
      await f.request(action("four", { artifactId: first.artifact.id })),
    ).toMatchObject({ kind: "error", code: "ARTIFACTS_LIMIT" });

    published(await f.request(action("another")));
    expect(await f.request(action("third artifact"))).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_LIMIT",
    });
    expect(await f.request(action("x".repeat(65)))).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_LIMIT",
    });
  });

  it("fails closed on corrupt storage without rewriting it", async () => {
    const f = fixture({ corrupt: true });
    expect(await f.request({ op: "list" })).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_UNAVAILABLE",
    });
    expect(readFileSync(path.join(f.home, "artifacts", "state.json"), "utf8")).toBe(
      "{not json",
    );
  });

  it("denies before parsing when the session loses access", async () => {
    const f = fixture();
    f.deny();
    expect(await f.request({ op: "list" })).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_DENIED",
    });
  });

  it("rejects a malformed request without touching storage", async () => {
    const f = fixture();
    expect(await f.request({ op: "publish" } as unknown as ArtifactsAction)).toMatchObject({
      kind: "error",
      code: "ARTIFACTS_INVALID",
    });
  });
});
