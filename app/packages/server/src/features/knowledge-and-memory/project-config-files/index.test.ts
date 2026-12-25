import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PROJECT_CONFIG_FILE_NAME,
  hasProjectConfigFile,
  PROJECT_CONFIG_FILE_NAMES,
  resolveProjectConfigFilePath,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

describe("project config files", () => {
  let root: string;
  let warn: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    root = createTempDirSync("project-config-files-", { cleanup: "manual" });
    warn = vi.fn();
  });

  afterEach(() => {
    removeTempDirSync(root);
  });

  it("reads only amble.json", () => {
    expect(PROJECT_CONFIG_FILE_NAMES).toEqual(["amble.json"]);
    expect(DEFAULT_PROJECT_CONFIG_FILE_NAME).toBe("amble.json");
  });

  it("reads amble.json when it is the only config", () => {
    writeFileSync(join(root, "amble.json"), "{}");

    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "amble.json"));
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns the amble.json new-file default for a project without a config", () => {
    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "amble.json"));
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["amble.json"])("detects %s as a project config", (name) => {
    expect(hasProjectConfigFile(new Set([name]))).toBe(true);
  });

  it("does not treat unrelated files as a project config", () => {
    expect(hasProjectConfigFile(new Set(["package.json"]))).toBe(false);
    expect(hasProjectConfigFile(new Set())).toBe(false);
  });
});
