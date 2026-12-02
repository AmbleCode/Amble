import { describe, expect, it } from "vitest";
import { openDesignContext } from "./model";
import { createDesignContextRepository } from "./repository";
import { designContextScope, validateReferenceValue, type DesignReference } from "./reference";

const storedReference: DesignReference = {
  id: "logo",
  title: "Approved logo",
  kind: "file",
  value: "design/logo.png",
  approved: true,
};
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
function fixture() {
  const values = new Map<string, string>();
  let failWrite = false;
  const repository = createDesignContextRepository({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      if (failWrite) throw new Error("DISK_FAILED");
      values.set(key, value);
    },
  });
  const scope = designContextScope("hostA", "projectA");
  const model = openDesignContext({ scope, repository, createId: () => "new-ref" });
  model.activate();
  return {
    model,
    repository,
    values,
    scope,
    failWrite: () => {
      failWrite = true;
    },
  };
}

describe("reusable project design context", () => {
  it("persists approved references only in their selected host/project scope", async () => {
    const { model, repository, scope } = fixture();
    await flush();
    model.start("file");
    model.change("title", "Approved logo");
    model.change("value", "design/logo.png");
    await model.save();
    expect(model.getState().issue).toEqual("approvalRequired");
    expect(await repository.load(scope)).toEqual([]);
    model.approve(true);
    await model.save();
    expect(await repository.load(scope)).toEqual([{ ...storedReference, id: "new-ref" }]);
    expect(await repository.load(designContextScope("hostB", "projectA"))).toEqual([]);
    expect(await repository.load(designContextScope("hostA", "projectB"))).toEqual([]);
  });
  it("builds ordinary draft context and existing workspace file attachments on explicit selection", async () => {
    const { model } = fixture();
    await flush();
    model.start("file");
    model.change("title", "Logo");
    model.change("value", "design\\logo.png");
    model.approve(true);
    await model.save();
    expect(model.selection()).toEqual({ text: "", files: [] });
    model.toggle("new-ref");
    expect(model.selection()).toEqual({
      text: "Project design references selected for this request:\n\nLogo (file):\ndesign\\logo.png",
      files: [
        { kind: "workspace_file", path: "design/logo.png", selection: { kind: "whole_file" } },
      ],
    });
  });
  it("requires approval again after an edit and retains edits after write failure", async () => {
    const { model, failWrite } = fixture();
    await flush();
    model.start("note");
    model.change("title", "Palette");
    model.change("value", "Use the existing project tokens.");
    model.approve(true);
    model.change("value", "Use the approved dark palette.");
    expect(model.getState().draft?.approved).toEqual(false);
    model.approve(true);
    failWrite();
    await model.save();
    expect(model.getState()).toMatchObject({
      pending: false,
      failure: "saveFailed",
      references: [],
      draft: { title: "Palette", value: "Use the approved dark palette.", approved: true },
    });
  });
  it("prevents duplicate writes while preserving a pending editor", async () => {
    let complete!: () => void;
    let writes = 0;
    const model = openDesignContext({
      scope: "a",
      repository: {
        load: async () => [],
        save: async () => {
          writes++;
          await new Promise<void>((resolve) => {
            complete = resolve;
          });
        },
      },
      createId: () => "id",
    });
    model.activate();
    await flush();
    model.start("note");
    model.change("title", "Type");
    model.change("value", "Use project typography");
    model.approve(true);
    const pending = model.save();
    await model.save();
    model.change("value", "Changed");
    expect(writes).toEqual(1);
    expect(model.getState().draft?.value).toEqual("Use project typography");
    complete();
    await pending;
    expect(model.getState().draft).toEqual(null);
  });
  it("ignores late loads after closing and remains usable after StrictMode replay", async () => {
    const completions: ((value: DesignReference[]) => void)[] = [];
    const model = openDesignContext({
      scope: "a",
      repository: {
        load: () => new Promise((resolve) => completions.push(resolve)),
        save: async () => undefined,
      },
    });
    model.activate();
    model.close();
    model.activate();
    completions[0]!([storedReference]);
    await flush();
    expect(model.getState().status).toEqual("loading");
    completions[1]!([]);
    await flush();
    expect(model.getState().status).toEqual("ready");
    model.start("note");
    expect(model.getState().draft?.kind).toEqual("note");
  });
  it("preserves damaged stored data and reports a visible load failure", async () => {
    const { model, values, scope } = fixture();
    await flush();
    model.close();
    values.set(scope, '[{"id":"unsafe","kind":"file","value":"../../private"}]');
    const fresh = openDesignContext({
      scope,
      repository: createDesignContextRepository({
        getItem: async (key) => values.get(key) ?? null,
        setItem: async (key, value) => {
          values.set(key, value);
        },
      }),
    });
    fresh.activate();
    await flush();
    expect(fresh.getState().status).toEqual("loadFailed");
    expect(values.get(scope)).toEqual('[{"id":"unsafe","kind":"file","value":"../../private"}]');
  });
  it("rejects duplicate saved IDs and oversized escaped metadata without overwriting stored data", async () => {
    const { repository, values, scope } = fixture();
    await flush();
    values.set(scope, JSON.stringify([storedReference, storedReference]));
    await expect(repository.load(scope)).rejects.toThrow("DESIGN_CONTEXT_INVALID_STORAGE");
    const oversized = Array.from({ length: 40 }, (_, index) => ({
      id: `note-${index}`,
      title: "Design",
      kind: "note" as const,
      value: '"'.repeat(4000),
      approved: true as const,
    }));
    await expect(repository.save(scope, oversized)).rejects.toThrow(
      "DESIGN_CONTEXT_STORAGE_TOO_LARGE",
    );
    expect(values.get(scope)).toEqual(JSON.stringify([storedReference, storedReference]));
  });
  it.each([
    "../../secret",
    "assets/../../secret",
    "C:\\private.png",
    "/private.png",
    "\\\\host\\share.png",
    "assets//logo.png",
    "assets/./logo.png",
    "https://example.com/logo.png",
  ])("does not save a path outside the project: %s", (path) => {
    expect(validateReferenceValue("file", path)).toEqual("invalidPath");
  });
  it.each([
    "http://example.com/design",
    "file:///secret",
    "https://user:token@example.com/design",
    "not a URL",
  ])("rejects unsupported or credential-bearing reference links: %s", (url) => {
    expect(validateReferenceValue("link", url)).toEqual("invalidLink");
  });
});
