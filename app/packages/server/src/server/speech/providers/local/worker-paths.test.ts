// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { enterSherpaModelsDir } from "./worker-paths.js";

const modelsDir = path.resolve("/profiles/Zoë 語/models");

describe("enterSherpaModelsDir", () => {
  it("moves into the models folder and returns the path below it", () => {
    const visited: string[] = [];
    const result = enterSherpaModelsDir(
      modelsDir,
      path.join(modelsDir, "stt", "tokens.txt"),
      (dir) => visited.push(dir),
    );

    expect(result).toBe(path.join("stt", "tokens.txt"));
    expect(visited).toEqual([modelsDir]);
  });

  it("keeps a path outside the models folder unchanged", () => {
    const outside = path.resolve("/app/assets/silero_vad.onnx");
    const visited: string[] = [];

    expect(enterSherpaModelsDir(modelsDir, outside, (dir) => visited.push(dir))).toBe(outside);
    expect(visited).toEqual([]);
  });

  it("keeps the full path when the models folder cannot be entered", () => {
    const target = path.join(modelsDir, "stt");

    expect(
      enterSherpaModelsDir(modelsDir, target, () => {
        throw new Error("ENOENT");
      }),
    ).toBe(target);
  });
});
