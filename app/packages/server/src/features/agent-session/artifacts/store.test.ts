import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  ArtifactsStorageError,
  ArtifactsStore,
  type StoredArtifact,
  type StoredArtifactVersion,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];

afterEach(() => {
  for (const directory of homes.splice(0)) removeTempDirSync(directory);
});

function home(): string {
  const directory = createTempDirSync("amble-artifacts-", { cleanup: "manual" });
  homes.push(directory);
  return directory;
}

function version(id: string, content = "hello"): StoredArtifactVersion {
  return {
    id,
    version: 1,
    title: "Report",
    content,
    contentHash: "a".repeat(64),
    createdAt: "2026-11-15T12:00:00.000Z",
  };
}

function artifact(id: string, versions: StoredArtifactVersion[]): StoredArtifact {
  return {
    id,
    kind: "markdown",
    title: "Report",
    createdAt: "2026-11-15T12:00:00.000Z",
    updatedAt: "2026-11-15T12:00:00.000Z",
    archivedAt: null,
    versions,
  };
}

describe("artifact store", () => {
  it("persists an artifact and reloads it with its versions", () => {
    const directory = home();
    new ArtifactsStore(directory).save(artifact("a1", [version("a1-v1")]));

    const reopened = new ArtifactsStore(directory);
    expect(reopened.get("a1")).toMatchObject({
      id: "a1",
      kind: "markdown",
      versions: [{ id: "a1-v1", content: "hello" }],
    });
    expect(reopened.list()).toHaveLength(1);
  });

  it("fails closed on corrupt storage without rewriting the file", () => {
    const directory = home();
    const file = path.join(directory, "artifacts", "state.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "{not json", "utf8");

    expect(() => new ArtifactsStore(directory)).toThrow(ArtifactsStorageError);
    expect(readFileSync(file, "utf8")).toBe("{not json");
  });

  it("enforces the artifact, version, content and state bounds", () => {
    const directory = home();
    const store = new ArtifactsStore(directory, {
      limits: {
        maxArtifacts: 1,
        maxVersionsPerArtifact: 1,
        maxContentBytes: 8,
        maxStateBytes: 16 * 1024,
      },
    });
    store.save(artifact("a1", [version("a1-v1")]));

    expect(() => store.save(artifact("a2", [version("a2-v1")]))).toThrow(ArtifactsStorageError);
    expect(() => store.save(artifact("a1", [version("a1-v1"), version("a1-v2")]))).toThrow(
      ArtifactsStorageError,
    );
    expect(() => store.save(artifact("a1", [version("a1-v1", "far too much text")]))).toThrow(
      ArtifactsStorageError,
    );

    const tinyHome = home();
    const tiny = new ArtifactsStore(tinyHome, { limits: { maxStateBytes: 10 } });
    expect(() => tiny.save(artifact("a1", [version("a1-v1")]))).toThrow(ArtifactsStorageError);
  });

  it("removes only the requested artifact", () => {
    const directory = home();
    const store = new ArtifactsStore(directory, { limits: { maxArtifacts: 2 } });
    store.save(artifact("a1", [version("a1-v1")]));
    store.save(artifact("a2", [version("a2-v1")]));

    expect(store.remove("a1")).toBe(true);
    expect(store.remove("a1")).toBe(false);
    expect(store.list().map((entry) => entry.id)).toEqual(["a2"]);
  });
});
