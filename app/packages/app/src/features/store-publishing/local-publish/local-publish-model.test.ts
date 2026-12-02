import { expect, test, vi } from "vitest";
import { configurationFrom, createLocalPublishModel, draftFrom } from "./local-publish-model";
import type { LocalPublishSnapshot, LocalPublishResult } from "@getpaseo/protocol/local-publish";

const snapshot = (): LocalPublishSnapshot => ({
  workspaceId: "w",
  revision: 0,
  apps: [],
  suggestions: [],
});
test("recipe preserves exact no-shell arguments and rejects partial cadence", () => {
  const draft = {
    ...draftFrom(),
    name: "App",
    appId: "app",
    command: "npm",
    args: '["run","build"]',
  };
  expect(configurationFrom(draft).config?.buildCommand).toEqual({
    command: "npm",
    args: ["run", "build"],
  });
  expect(configurationFrom({ ...draft, repeat: true, minutes: "5x" }).error).toBeTruthy();
  expect(configurationFrom({ ...draft, outputDirectory: "../../source" }).error).toBeTruthy();
  expect(configurationFrom({ ...draft, args: "not-json" }).error).toBeTruthy();
});
test("opening and polling do not configure; dirty edits survive status updates", async () => {
  const localPublish = vi.fn(async () => ({ snapshot: snapshot() }));
  const model = createLocalPublishModel("w");
  model.connect({ localPublish });
  await model.inspect();
  model.add();
  model.change({ name: "In progress" });
  await model.inspect();
  expect(model.getState().draft?.name).toBe("In progress");
  expect(
    localPublish.mock.calls
      .flat()
      .every((input: unknown) => (input as { operation: string }).operation === "inspect"),
  ).toBe(true);
});
test("new app retains the current ID and recipe through Back and Add, then clears after save", async () => {
  let current = snapshot();
  const model = createLocalPublishModel("w");
  model.connect({
    async localPublish(input) {
      if (input.operation === "configure")
        current = {
          ...current,
          revision: 1,
          apps: [
            {
              config: input.config,
              revision: 1,
              target: { workspaceId: "w", scriptName: "amble-local-publish:notes" },
              currentReleaseId: null,
              history: [],
              lastBuild: null,
              serving: { state: "stopped" },
              automaticBuildsPaused: false,
              nextBuildAt: null,
            },
          ],
        };
      return { snapshot: current };
    },
  });
  await model.inspect();
  model.add();
  model.change({ name: "Field notes" });
  model.change({ appId: "note" });
  model.change({
    appId: "notes",
    command: "npm",
    args: '["run","build"]',
    repeat: true,
    minutes: "45",
  });
  const draft = model.getState().draft;
  model.select(null);
  model.add();
  expect(model.getState().draft).toEqual(draft);
  await model.save(false);
  model.add();
  expect(model.getState().draft).toEqual(draftFrom());
});
test("retired host response cannot replace state", async () => {
  let resolve!: (result: LocalPublishResult) => void;
  const model = createLocalPublishModel("w");
  model.connect({
    localPublish: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const pending = model.inspect();
  model.connect(null);
  resolve({ snapshot: snapshot() });
  await pending;
  expect(model.getState().snapshot).toBeNull();
});
test("uncertain configure is inspected and never replayed or followed by build", async () => {
  const requests: string[] = [];
  const model = createLocalPublishModel("w");
  model.connect({
    async localPublish(input) {
      requests.push(input.operation);
      if (input.operation === "configure") throw new Error("timeout");
      return { snapshot: snapshot() };
    },
  });
  await model.inspect();
  model.add();
  model.change({ name: "App", appId: "app" });
  await model.save(true);
  expect(requests).toEqual(["inspect", "configure", "inspect"]);
  expect(model.getState().unknown).toBe(true);
  expect(model.getState().draft?.name).toBe("App");
});

test("a saved recipe followed by a rejected build reports the partial outcome with manual cadence", async () => {
  let current = snapshot();
  const requests: string[] = [];
  const model = createLocalPublishModel("w");
  model.connect({
    async localPublish(input) {
      requests.push(input.operation);
      if (input.operation === "configure")
        current = {
          ...current,
          revision: 1,
          apps: [
            {
              config: input.config,
              revision: 1,
              target: { workspaceId: "w", scriptName: `amble-local-publish:${input.config.appId}` },
              history: [],
              currentReleaseId: null,
              lastBuild: null,
              nextBuildAt: null,
              serving: { state: "stopped" },
              automaticBuildsPaused: false,
            },
          ],
        };
      if (input.operation === "build") throw new Error("LOCAL_PUBLISH_BUILD_FAILED");
      return { snapshot: current };
    },
  });
  await model.inspect();
  model.add();
  model.change({ name: "App", appId: "app" });
  await model.save(true);
  expect(requests).toEqual(["inspect", "configure", "build", "inspect"]);
  expect(model.getState().snapshot?.apps[0].config.cadence).toEqual({ kind: "manual" });
  expect(model.getState().message).toMatch(/^Settings saved\./);
  expect(model.getState().selected).toBe("app");
});

test("an unclear save snapshot keeps the draft and requires inspection before building", async () => {
  const requests: string[] = [];
  const model = createLocalPublishModel("w");
  model.connect({
    async localPublish(input) {
      requests.push(input.operation);
      return { snapshot: snapshot() };
    },
  });
  await model.inspect();
  model.add();
  model.change({ name: "App", appId: "app" });
  await model.save(true);
  expect(requests).toEqual(["inspect", "configure", "inspect"]);
  expect(model.getState().draft?.name).toBe("App");
  expect(model.getState().unknown).toBe(true);
});
