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

  it("orders the names amble.json, lyre.json, paseo.json", () => {
    expect(PROJECT_CONFIG_FILE_NAMES).toEqual(["amble.json", "lyre.json", "paseo.json"]);
    expect(DEFAULT_PROJECT_CONFIG_FILE_NAME).toBe("amble.json");
  });

  it("uses amble.json when every name is present and warns once about the shadowed files", () => {
    for (const name of PROJECT_CONFIG_FILE_NAMES) writeFileSync(join(root, name), "{}");

    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "amble.json"));
    resolveProjectConfigFilePath(root, { warn });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("lyre.json and paseo.json ignored because amble.json exists");
  });

  it("uses lyre.json over paseo.json", () => {
    writeFileSync(join(root, "lyre.json"), "{}");
    writeFileSync(join(root, "paseo.json"), "{}");

    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "lyre.json"));
    expect(warn).toHaveBeenCalledWith("paseo.json ignored because lyre.json exists");
  });

  it("keeps reading paseo.json when it is the only config", () => {
    writeFileSync(join(root, "paseo.json"), "{}");

    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "paseo.json"));
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns the amble.json new-file default for a project without a config", () => {
    expect(resolveProjectConfigFilePath(root, { warn })).toBe(join(root, "amble.json"));
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["amble.json", "lyre.json", "paseo.json"])("detects %s as a project config", (name) => {
    expect(hasProjectConfigFile(new Set([name]))).toBe(true);
  });

  it("does not treat unrelated files as a project config", () => {
    expect(hasProjectConfigFile(new Set(["package.json"]))).toBe(false);
    expect(hasProjectConfigFile(new Set())).toBe(false);
  });
});
