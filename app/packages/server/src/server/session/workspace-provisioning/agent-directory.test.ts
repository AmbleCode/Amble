import path from "node:path";
import { expect, test } from "vitest";
import { resolveCreatedAgentDirectory } from "./agent-directory.js";

const root = path.resolve(path.sep === "\\" ? "C:/data" : "/data");
const workspaceDirectory = path.join(root, "home", "chat-workspaces", "6f0a");
const sourceCwd = workspaceDirectory;

// A chat workspace's directory is allocated here, so the caller has none to send. The
// agent must land on the allocated directory rather than on whatever the daemon's own
// working directory happens to be.
test("a request with no caller directory runs at the allocated workspace root", () => {
  expect(resolveCreatedAgentDirectory({ workspaceDirectory, sourceCwd, requestedCwd: "" })).toBe(
    workspaceDirectory,
  );
  expect(resolveCreatedAgentDirectory({ workspaceDirectory, sourceCwd, requestedCwd: "   " })).toBe(
    workspaceDirectory,
  );
});

test("a caller directory inside the source keeps its place under the created workspace", () => {
  const projectRoot = path.join(root, "repos", "project");
  expect(
    resolveCreatedAgentDirectory({
      workspaceDirectory: path.join(root, "worktrees", "login-fix"),
      sourceCwd: projectRoot,
      requestedCwd: path.join(projectRoot, "packages", "app"),
    }),
  ).toBe(path.join(root, "worktrees", "login-fix", "packages", "app"));
});

test("the allocated directory wins when the caller names the source itself", () => {
  const projectRoot = path.join(root, "repos", "project");
  expect(
    resolveCreatedAgentDirectory({
      workspaceDirectory: path.join(root, "worktrees", "login-fix"),
      sourceCwd: projectRoot,
      requestedCwd: projectRoot,
    }),
  ).toBe(path.join(root, "worktrees", "login-fix"));
});

test.each([
  ["a parent traversal", "inside/../../outside"],
  ["a sibling of the source", path.join(root, "repos", "other")],
  ["the directory above the source", root],
])("refuses %s as an agent directory", (_label, requestedCwd) => {
  const projectRoot = path.join(root, "repos", "project");
  expect(() =>
    resolveCreatedAgentDirectory({
      workspaceDirectory,
      sourceCwd: projectRoot,
      requestedCwd,
    }),
  ).toThrow("Agent directory must be inside the workspace source");
});

test("a subdirectory of the source is not a parent traversal", () => {
  const projectRoot = path.join(root, "repos", "project");
  expect(
    resolveCreatedAgentDirectory({
      workspaceDirectory,
      sourceCwd: projectRoot,
      requestedCwd: path.join(projectRoot, "inside", "..", "other"),
    }),
  ).toBe(path.join(workspaceDirectory, "other"));
});
