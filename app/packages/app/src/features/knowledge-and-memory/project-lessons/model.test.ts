import { expect, test, vi } from "vitest";
import { openProjectLessons } from "./model";
import type { LessonEvidence, ProjectLessonsPort, ProjectLessonsResult } from "./contracts";
const ref: LessonEvidence = {
  id: "m",
  projectId: "project",
  conversationId: "chat",
  provider: "provider",
  messageId: "m",
  revision: "r1",
  sourceRevision: null,
  resultRevision: null,
  kind: "user-correction",
};
test("proposal drafts survive hiding; changed scope evidence is refused", () => {
  const model = openProjectLessons("scope", "project");
  model.edit({ title: "Keep my correction", text: "Draft", applicability: "Test" });
  model.selectEvidence(ref);
  model.configure({ scopeKey: "scope", active: false, port: null });
  expect(model.getState().title).toBe("Keep my correction");
  expect(model.getState().evidence).toEqual([ref]);
  model.selectEvidence({ ...ref, projectId: "other" });
  expect(model.getState().evidence).toEqual([ref]);
  expect(() => model.configure({ scopeKey: "other", active: true, port: null })).toThrow(
    "PROJECT_LESSONS_SCOPE_CHANGED",
  );
});
test("late lesson list cannot refill a hidden or reconnected project view", async () => {
  let resolve!: (result: ProjectLessonsResult) => void;
  const port: ProjectLessonsPort = {
    execute: () =>
      new Promise((done) => {
        resolve = done;
      }),
  };
  const model = openProjectLessons("scope", "project");
  model.configure({ scopeKey: "scope", active: true, port });
  const pending = model.load();
  model.configure({ scopeKey: "scope", active: false, port: null });
  resolve({ type: "lessons", lessons: [], memoryEnabled: true });
  await pending;
  expect(model.getState().loaded).toBe(false);
  expect(model.getState().memoryEnabled).toBe(false);
});
test("recall only reaches unsent owner after an authorized current result", async () => {
  const model = openProjectLessons("scope", "project");
  const onUse = vi.fn();
  let resolve!: (result: ProjectLessonsResult) => void;
  model.configure({
    scopeKey: "scope",
    active: true,
    port: {
      execute: () =>
        new Promise((done) => {
          resolve = done;
        }),
    },
  });
  model.select("lesson");
  const pending = model.recall(onUse);
  model.configure({ scopeKey: "scope", active: false, port: null });
  resolve({ type: "recall", lessons: [], text: "Stale private context" });
  await pending;
  expect(onUse).not.toHaveBeenCalled();
});
