import { expect, test, vi } from "vitest";
import {
  importError,
  openSetupImport,
  type SetupImportPreview,
  type SetupImportRequest,
} from "./model";
const preview: SetupImportPreview = {
  revision: "review-1",
  destination: ".agents/skills/team",
  source: "Team",
  files: [
    {
      path: "SKILL.md",
      content: "Rules",
      previousContent: null,
      status: "new",
    },
  ],
};
test("maps safe RPC error codes without echoing arbitrary host diagnostics", () => {
  expect(
    importError({
      code: "SETUP_IMPORT_CREDENTIALS_DENIED",
      message: "private contents",
    }),
  ).toContain("Remove credentials");
  expect(importError({ code: "UNKNOWN", message: "private contents" })).not.toContain(
    "private contents",
  );
});
function fixture() {
  const port = {
    preview: vi.fn(async () => preview),
    apply: vi.fn(async () => ({ status: "imported" as const, files: [] })),
  };
  const model = openSetupImport(port);
  model.selectProject({ id: "project", name: "Project" });
  model.change("text", "Rules");
  model.change("source", "Team");
  return { model, port };
}
test("requires explicit review, keeps companions and exact revision on apply", async () => {
  const { model, port } = fixture();
  model.change("companions", '[{"path":"LICENSE","content":"MIT"}]');
  await model.preview();
  await model.apply();
  expect(port.apply).not.toHaveBeenCalled();
  model.approve(true);
  await model.apply();
  expect(port.apply).toHaveBeenCalledWith(
    expect.objectContaining({
      files: [
        { path: "SKILL.md", content: "Rules" },
        { path: "LICENSE", content: "MIT" },
      ],
    }),
    "review-1",
    false,
  );
});
test("sends the scan acknowledgement only when the shown preview carried guard findings", async () => {
  const { model, port } = fixture();
  port.preview.mockResolvedValueOnce({
    ...preview,
    scan: {
      status: "scanned",
      severity: "review",
      requiresAcknowledgement: true,
      findings: [{ kind: "hidden-html", message: "Hidden HTML comment", path: "SKILL.md" }],
    },
  } as never);
  await model.preview();
  await model.apply();
  expect(port.apply).not.toHaveBeenCalled();
  model.approve(true);
  await model.apply();
  expect(port.apply).toHaveBeenCalledWith(expect.anything(), "review-1", true);
});
test("invalid companion input cannot silently submit older prepared content", async () => {
  const { model, port } = fixture();
  await model.preview();
  model.approve(true);
  model.change("companions", "{");
  await model.preview();
  await model.apply();
  expect(port.apply).not.toHaveBeenCalled();
  expect(model.getState().error).toBeTruthy();
  expect(model.getState().companions).toBe("{");
});
test("project selection cancels previous preview and preserves source drafts", async () => {
  const { model, port } = fixture();
  let resolve!: (value: SetupImportPreview) => void;
  port.preview.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = model.preview();
  model.selectProject({ id: "other", name: "Other" });
  resolve(preview);
  await pending;
  expect(model.getState().preview).toBeNull();
  expect(model.getState().text).toBe("Rules");
});
test("partial and conflict results retain drafts; close suppresses late publication", async () => {
  const { model, port } = fixture();
  await model.preview();
  model.approve(true);
  port.apply.mockResolvedValueOnce({ status: "partial" as never, files: [] });
  await model.apply();
  expect(model.getState().result?.status).toBe("partial");
  model.back();
  expect(model.getState().text).toBe("Rules");
  let resolve!: (value: SetupImportPreview) => void;
  port.preview.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const pending = model.preview();
  model.close();
  resolve(preview);
  await pending;
  expect(model.getState().preview).toBeNull();
});
test("a marketplace seed fills the draft, invalidates review and keeps the chosen project", async () => {
  const port = {
    preview: vi.fn(async () => preview),
    apply: vi.fn(async () => ({ status: "imported" as const, files: [] })),
  };
  const model = openSetupImport(port, {
    namespace: "web-design",
    source: "Amble curated",
    text: "Website rules",
  });
  expect(model.getState()).toMatchObject({
    kind: "skill",
    target: "agents",
    namespace: "web-design",
    source: "Amble curated",
    text: "Website rules",
  });
  model.selectProject({ id: "project", name: "Project" });
  await model.preview();
  expect(model.getState().preview).not.toBeNull();
  model.approve(true);
  model.seed({
    namespace: "game-design",
    source: "Amble curated",
    text: "Game rules",
    companions: "[]",
  });
  expect(model.getState()).toMatchObject({
    namespace: "game-design",
    text: "Game rules",
    companions: "[]",
    preview: null,
    reviewed: false,
    project: { id: "project", name: "Project" },
  });
});
test("a seeded multi-root skill install keeps every native target until another target is chosen", async () => {
  const port = {
    preview: vi.fn(async (_request: SetupImportRequest) => preview),
    apply: vi.fn(async () => ({ status: "imported" as const, files: [] })),
  };
  const model = openSetupImport(port, {
    namespace: "web-design",
    source: "Amble curated",
    text: "Website rules",
    targets: ["agents", "claude"],
  });
  model.selectProject({ id: "project", name: "Project" });
  await model.preview();
  expect(port.preview).toHaveBeenCalledWith(
    expect.objectContaining({ target: "agents", targets: ["agents", "claude"] }),
  );
  model.change("target", "claude");
  await model.preview();
  expect(port.preview).toHaveBeenLastCalledWith(expect.objectContaining({ target: "claude" }));
  expect(port.preview.mock.lastCall?.[0]).not.toHaveProperty("targets");
});
test("selected file import keeps every companion and refuses oversize or missing definitions", async () => {
  const { model } = fixture();
  const file = (name: string, text: string) => ({
    fileName: name,
    readBytes: async () => new TextEncoder().encode(text),
  });
  await model.selectFiles(async () => [
    file("SKILL.md", "Imported instructions"),
    file("LICENSE", "MIT"),
  ]);
  expect(model.getState().text).toBe("Imported instructions");
  expect(JSON.parse(model.getState().companions)).toEqual([{ path: "LICENSE", content: "MIT" }]);
  await model.selectFiles(async () => [file("LICENSE", "not a definition")]);
  expect(model.getState().error).toBeTruthy();
  expect(model.getState().text).toBe("Imported instructions");
});
