import { expect, test } from "vitest";
import { assertNoProjectLane, type FastlaneLaneEnvironment } from "./fastlane-safety.js";

function environment(files: Record<string, true>): FastlaneLaneEnvironment {
  return {
    exists: (path) => files[path] === true,
    join: (...parts) => parts.join("/"),
  };
}

test("refuses a top-level Fastfile", () => {
  expect(() => assertNoProjectLane(environment({ "/proj/Fastfile": true }), "/proj")).toThrowError(
    /fastlane lane/,
  );
});

test("refuses a fastlane Fastfile and Pluginfile", () => {
  expect(() =>
    assertNoProjectLane(environment({ "/proj/fastlane/Fastfile": true }), "/proj"),
  ).toThrowError(/fastlane lane/);
  expect(() =>
    assertNoProjectLane(environment({ "/proj/fastlane/Pluginfile": true }), "/proj"),
  ).toThrowError(/fastlane lane/);
});

test("refuses a root Pluginfile", () => {
  expect(() =>
    assertNoProjectLane(environment({ "/proj/Pluginfile": true }), "/proj"),
  ).toThrowError(/fastlane lane/);
});

test("allows a project with no lane", () => {
  expect(() => assertNoProjectLane(environment({}), "/proj")).not.toThrow();
});
