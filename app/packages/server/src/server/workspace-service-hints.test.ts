import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceServiceHintStore } from "./workspace-service-hints.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("WorkspaceServiceHintStore", () => {
  it("survives a restart and forgets removed services", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "service-hints-"));
    dirs.push(dir);
    const file = path.join(dir, "hints.json");
    const hint = { workspaceId: "w1", scriptName: "landing", terminalId: "t1", port: 5000 };
    new WorkspaceServiceHintStore(file).set(hint);

    const restarted = new WorkspaceServiceHintStore(file);
    expect(restarted.get(hint)).toEqual(hint);
    restarted.remove(hint);
    expect(new WorkspaceServiceHintStore(file).get(hint)).toBeNull();
  });

  it("starts empty when the file is damaged", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "service-hints-"));
    dirs.push(dir);
    const file = path.join(dir, "hints.json");
    writeFileSync(file, "{not json");
    expect(
      new WorkspaceServiceHintStore(file).get({ workspaceId: "w", scriptName: "s" }),
    ).toBeNull();
  });
});
