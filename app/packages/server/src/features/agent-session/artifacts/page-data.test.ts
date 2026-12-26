import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  ARTIFACT_PAGE_VALUE_MAX_BYTES,
  ArtifactsActionSchema,
  type ArtifactsAction,
  type ArtifactsResult,
} from "@getpaseo/protocol/artifacts";
import { createArtifactsService } from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];

afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function host(home = createTempDirSync("amble-pages-", { cleanup: "manual" })) {
  homes.push(home);
  const service = createArtifactsService({ hostHome: home });
  let sequence = 0;
  return {
    home,
    request: (action: ArtifactsAction): Promise<ArtifactsResult> =>
      service.handle(
        { requestId: `request-${++sequence}`, action },
        { assertDeveloper: () => undefined },
      ),
  };
}

type Host = ReturnType<typeof host>;

async function publish(at: Host, content: string, artifactId?: string, kind = "html" as const) {
  const result = await at.request({
    op: "publish",
    kind,
    title: "Tracker",
    content,
    ...(artifactId ? { artifactId } : {}),
  });
  if (result.kind !== "published") throw new Error(JSON.stringify(result));
  return result.artifact.id;
}

async function entries(at: Host, artifactId: string) {
  const result = await at.request({ op: "data.get", artifactId });
  if (result.kind !== "data") throw new Error(JSON.stringify(result));
  return result.entries;
}

const set = (at: Host, artifactId: string, key: string, value: string) =>
  at.request({ op: "data.set", artifactId, key, value });

describe("live page data", () => {
  it("keeps a page's data across new versions and a restart", async () => {
    const at = host();
    const id = await publish(at, "<p>one</p>");
    expect(await entries(at, id)).toEqual([]);
    await set(at, id, "__proto__", '"kept"');
    await set(at, id, "done", "[1,2]");
    await publish(at, "<p>two</p>", id);
    expect(await entries(host(at.home), id)).toEqual([
      { key: "__proto__", value: '"kept"' },
      { key: "done", value: "[1,2]" },
    ]);
    // The library file stays readable by a host that knows nothing about page data.
    const state = readFileSync(path.join(at.home, "artifacts", "state.json"), "utf8");
    expect(state).not.toContain("kept");
    await at.request({ op: "data.remove", artifactId: id, key: "done" });
    expect(await entries(at, id)).toEqual([{ key: "__proto__", value: '"kept"' }]);
  });

  it("deletes the data with the page", async () => {
    const at = host();
    const id = await publish(at, "<p></p>");
    await set(at, id, "a", "1");
    await at.request({ op: "delete", artifactId: id });
    expect(readdirSync(path.join(at.home, "artifacts", "data"))).toEqual([]);
    expect(await at.request({ op: "data.get", artifactId: id })).toMatchObject({
      code: "ARTIFACTS_NOT_FOUND",
    });
  });

  it("refuses data on other kinds, archived pages and values that are not JSON", async () => {
    const at = host();
    const note = await at.request({ op: "publish", kind: "markdown", title: "n", content: "n" });
    if (note.kind !== "published") throw new Error("publish failed");
    expect(await set(at, note.artifact.id, "a", "1")).toMatchObject({ code: "ARTIFACTS_INVALID" });
    const id = await publish(at, "<p></p>");
    await set(at, id, "a", "1");
    expect(await set(at, id, "b", "{nope")).toMatchObject({ code: "ARTIFACTS_INVALID" });
    await at.request({ op: "archive", artifactId: id, archived: true });
    expect(await set(at, id, "a", "2")).toMatchObject({ code: "ARTIFACTS_INVALID" });
    expect(await entries(at, id)).toEqual([{ key: "a", value: "1" }]);
  });

  it("bounds keys, values and the whole page", async () => {
    for (const key of [".", "..", "a/b", "", "x".repeat(129)]) {
      expect(
        ArtifactsActionSchema.safeParse({ op: "data.remove", artifactId: "a", key }).success,
      ).toBe(false);
    }
    const at = host();
    const id = await publish(at, "<p></p>");
    // Fewer characters than the limit, more bytes.
    const wide = JSON.stringify("é".repeat(ARTIFACT_PAGE_VALUE_MAX_BYTES / 2));
    expect(await set(at, id, "wide", wide)).toMatchObject({ code: "ARTIFACTS_LIMIT" });
    const big = JSON.stringify("x".repeat(ARTIFACT_PAGE_VALUE_MAX_BYTES - 2));
    for (const key of ["a", "b", "c"]) {
      expect(await set(at, id, key, big)).toMatchObject({ kind: "data_changed" });
    }
    expect(await set(at, id, "d", big)).toMatchObject({ code: "ARTIFACTS_LIMIT" });
    for (let index = 3; index < 256; index += 1) await set(at, id, `k${index}`, "1");
    expect(await set(at, id, "one-more", "1")).toMatchObject({ code: "ARTIFACTS_LIMIT" });
    expect((await entries(at, id)).length).toBe(256);
  });
});
