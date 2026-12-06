import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { editorRuntimeHash, editorRuntimeInputs, editorRuntimeScript } from "./runtime.generated";

// The editor page only runs a script whose sha256 its CSP names, so a stale or hand-edited bundle
// fails closed: the editor never boots. Regenerate with `node native-editor/build.mjs`.
describe("generated native editor runtime", () => {
  it("is the script its CSP hash allows", () => {
    expect(createHash("sha256").update(editorRuntimeScript).digest("base64")).toBe(
      editorRuntimeHash,
    );
  });

  it("was built from the current editor sources", () => {
    for (const [name, recorded] of Object.entries(editorRuntimeInputs)) {
      const current = createHash("sha256")
        .update(readFileSync(new URL(name, import.meta.url)))
        .digest("hex");
      expect({ name, sha256: current }).toEqual({ name, sha256: recorded });
    }
  });
});
