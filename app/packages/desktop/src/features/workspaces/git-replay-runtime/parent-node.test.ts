import path from "node:path";
import { describe, expect, it } from "vitest";
import { admitReplayParentNode, type ReplayParentNodeFacts } from "./parent-node.js";

const facts = (): ReplayParentNodeFacts => ({
  execPath: path.resolve("Amble.exe"),
  platform: "win32",
  nodeVersion: "24.20.0",
  electronVersion: "44.2.0",
  runAsNode: "1",
  execArgv: [],
});
describe("explicit packaged parent Node-mode contract", () => {
  it("admits actual non-browser self-node worker facts with empty Node flags", () => {
    const value = admitReplayParentNode(facts());
    expect(value.kind).toBe("electron-node-worker");
    expect(value.electronVersion).toBe("44.2.0");
    expect(Object.isFrozen(value)).toBe(true);
    expect(Object.isFrozen(value.execArgv)).toBe(true);
  });
  it.each([
    { runAsNode: undefined },
    { runAsNode: "0" },
    { processType: "browser" },
    { processType: "renderer" },
    { electronVersion: undefined },
    { electronVersion: "unknown" },
    { nodeVersion: "unknown" },
    { execArgv: ["--inspect"] },
    { execArgv: ["--require", "untrusted.js"] },
    { execArgv: ["--disable-warning=DEP0040"] },
    { execPath: "relative.exe" },
  ])("denies unsupported parent facts before artifact I/O: %j", (change) => {
    expect(() => admitReplayParentNode({ ...facts(), ...change })).toThrow(
      "GIT_TOOLS_EDITOR_UNAVAILABLE",
    );
  });
});
