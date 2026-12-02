import { expect, test } from "vitest";
import { classifyStudioPersistenceKey, STUDIO_FILE_DRAFT_PREFIX } from "./policy";
import { isStudioRoute } from "../protocol";

test("draft identity fields and routes reject every C0 control character", () => {
  const tuple = ["host", "/project", "main.ts"];
  for (let code = 0; code < 32; code++) {
    const control = String.fromCharCode(code);
    for (let field = 0; field < tuple.length; field++) {
      const invalid = [...tuple];
      invalid[field] += control;
      expect(classifyStudioPersistenceKey(STUDIO_FILE_DRAFT_PREFIX + JSON.stringify(invalid))).toBe(
        "private-owner",
      );
    }
    expect(isStudioRoute(`/project${control}`)).toBe(false);
  }
  expect(classifyStudioPersistenceKey(STUDIO_FILE_DRAFT_PREFIX + JSON.stringify(tuple))).toBe(
    "file-draft",
  );
  expect(isStudioRoute("/project/main.ts")).toBe(true);
});
