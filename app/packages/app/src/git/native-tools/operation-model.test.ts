import { describe, expect, it } from "vitest";
import { openGitOperationForm } from "./operation-model";

describe("Git operation forms", () => {
  it("requires an exact valid mainline when replaying a merge and rejects invalid partial edits", () => {
    const form = openGitOperationForm("revert", { ref: "a".repeat(40) }, 2);
    expect(form.getState().operation).toBeNull();
    form.setField("mainline", "1");
    expect(form.getState().operation).toEqual({ kind: "revert", ref: "a".repeat(40), mainline: 1 });
    form.setField("mainline", "1 ");
    expect(form.getState().values.mainline).toBe("1 ");
    expect(form.getState().operation).toBeNull();
    form.setField("mainline", "3");
    expect(form.getState().operation).toBeNull();
    form.setField("ref", "b".repeat(40));
    expect(form.getState().parentCount).toBeUndefined();
    expect(form.getState().operation).toEqual({ kind: "revert", ref: "b".repeat(40), mainline: 3 });
  });
  it("validates the exact draft and never falls back to a previous valid reference", () => {
    const form = openGitOperationForm("branchCreate", { name: "feature/one" });
    expect(form.getState().operation).toEqual({ kind: "branchCreate", name: "feature/one" });
    form.setField("name", "feature/one ");
    expect(form.getState().values.name).toBe("feature/one ");
    expect(form.getState().operation).toBeNull();
    form.setField("name", "feature/two");
    expect(form.getState().operation).toEqual({ kind: "branchCreate", name: "feature/two" });
  });
  it("constructs independent create/edit forms and stops publishing after close", () => {
    const edit = openGitOperationForm("remoteSet", {
      name: "origin",
      url: "https://example.com/a.git",
    });
    const create = openGitOperationForm("remoteAdd");
    expect(create.getState().values).toEqual({});
    expect(edit.getState().operation?.kind).toBe("remoteSet");
    edit.close();
    edit.setField("name", "changed");
    expect(edit.getState().values.name).toBe("origin");
  });
  it("rejects credential-bearing remote URLs and renders exact partial edits", () => {
    const form = openGitOperationForm("remoteAdd", {
      name: "origin",
      url: "https://example.com/repo.git",
    });
    expect(form.getState().operation).not.toBeNull();
    form.setField("url", "https://secret@example.com/repo.git");
    expect(form.getState().operation).toBeNull();
    form.setField("url", "https://");
    expect(form.getState().values.url).toBe("https://");
    expect(form.getState().operation).toBeNull();
  });
  it("makes reset mode and optional stash intent explicit", () => {
    const reset = openGitOperationForm("reset", { ref: "HEAD" });
    expect(reset.getState().operation).toEqual({
      kind: "reset",
      ref: "HEAD",
      mode: "mixed",
      confirm: true,
    });
    reset.setField("mode", "hard");
    expect(reset.getState().operation).toEqual({
      kind: "reset",
      ref: "HEAD",
      mode: "hard",
      confirm: true,
    });
    const stash = openGitOperationForm("stashCreate");
    stash.setFlag("includeUntracked", true);
    expect(stash.getState().operation).toEqual({ kind: "stashCreate", includeUntracked: true });
  });
});
