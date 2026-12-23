import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createProjectCodeConsent,
  createProjectCodeConsentStore,
  projectCodeConfigHash,
} from "./project-code-consent.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

function environment(files: Record<string, string>) {
  return {
    exists: (path: string) => Object.hasOwn(files, path),
    join: (...parts: string[]) => parts.join("/").replace(/\/+/g, "/"),
    readTextFile: (path: string) => files[path] ?? null,
  };
}

describe("project code consent", () => {
  let home: string;

  beforeEach(() => {
    home = createTempDirSync("project-code-consent-", { cleanup: "manual" });
  });

  afterEach(() => {
    removeTempDirSync(home);
  });

  function consent(
    files: Record<string, string>,
    options: { isOwner?: boolean; roots?: string[]; workspaces?: string[] } = {},
  ) {
    const roots = options.roots ?? ["/proj"];
    return createProjectCodeConsent({
      home,
      environment: environment(files),
      projects: async () => roots.map((rootPath, index) => ({ projectId: `p${index}`, rootPath })),
      workspaces: async () => (options.workspaces ?? []).map((cwd) => ({ projectId: "p0", cwd })),
      isOwner: () => options.isOwner ?? true,
    });
  }

  it("hashes only the executable config files that exist", () => {
    const base = environment({
      "/proj/app.config.js": "export default {}",
      "/proj/app.config.ts": "export default {}",
    });
    expect(projectCodeConfigHash(base, "/proj")).toMatch(/^[a-f0-9]{64}$/);
    expect(projectCodeConfigHash(environment({}), "/proj")).toBeNull();
    const first = projectCodeConfigHash(base, "/proj");
    const changed = projectCodeConfigHash(
      environment({ "/proj/app.config.js": "export default { changed: true }" }),
      "/proj",
    );
    expect(changed).not.toBe(first);
  });

  it("requires consent for executable config, then grants it for that exact hash", async () => {
    const service = consent({ "/proj/app.config.js": "export default {}" });
    const initial = await service.status("/proj");
    expect(initial).toEqual({ status: "required", configHash: expect.any(String) });
    await expect(service.allows("/proj")).resolves.toBe(false);

    await expect(service.grant("/proj", initial.configHash!)).resolves.toEqual({
      status: "saved",
      configHash: initial.configHash,
    });
    await expect(service.status("/proj")).resolves.toEqual({
      status: "granted",
      configHash: initial.configHash,
    });
    await expect(service.allows("/proj")).resolves.toBe(true);
  });

  it("treats a project without executable config as not requiring consent", async () => {
    const service = consent({});
    await expect(service.status("/proj")).resolves.toEqual({
      status: "not-required",
      configHash: null,
    });
    await expect(service.allows("/proj")).resolves.toBe(true);
  });

  it("asks again when the executable config changes", async () => {
    const files = { "/proj/app.config.js": "export default {}" };
    const service = consent(files);
    const first = await service.status("/proj");
    await service.grant("/proj", first.configHash!);

    files["/proj/app.config.js"] = "export default { changed: true }";
    const changed = await service.status("/proj");
    expect(changed.status).toBe("stale");
    expect(changed.configHash).not.toBe(first.configHash);
    await expect(service.grant("/proj", first.configHash!)).resolves.toEqual({
      status: "stale",
      configHash: changed.configHash,
    });
    await expect(service.allows("/proj")).resolves.toBe(false);
    await expect(service.grant("/proj", changed.configHash!)).resolves.toMatchObject({
      status: "saved",
    });
  });

  it("keys consent to the project root so a worktree shares its project's decision", async () => {
    const service = consent(
      {
        "/proj/app.config.js": "export default { root: true }",
        "/proj/worktree/app.config.js": "export default { worktree: true }",
      },
      { workspaces: ["/proj/worktree"] },
    );
    const status = await service.status("/proj/worktree");
    await service.grant("/proj/worktree", status.configHash!);
    // The worktree's file content differs from the project root's, so the hash differs.
    await expect(service.status("/proj")).resolves.toMatchObject({ status: "stale" });
    await expect(service.status("/proj/worktree")).resolves.toMatchObject({ status: "granted" });
  });

  it("refuses consent from a connection that is not the Owner", async () => {
    const service = consent({ "/proj/app.config.js": "export default {}" }, { isOwner: false });
    await expect(service.grant("/proj", "hash")).rejects.toMatchObject({
      code: "STORE_PROJECT_CODE_CONSENT_OWNER_REQUIRED",
    });
  });

  it("fails closed when the stored record is damaged", async () => {
    const directory = join(home, "publish-config-consent");
    const store = createProjectCodeConsentStore(directory);
    await store.write("/proj", "hash");
    const service = consent({ "/proj/app.config.js": "export default {}" });
    await service.grant("/proj", (await service.status("/proj")).configHash!);
    // Corrupt every record in the store; status must not treat it as consent.
    const { readdirSync } = await import("node:fs");
    for (const file of readdirSync(directory)) writeFileSync(join(directory, file), "not json");
    const current = await service.status("/proj");
    expect(current.status).toBe("required");
    // A fresh approval repairs the record instead of treating damage as consent.
    await expect(service.grant("/proj", current.configHash!)).resolves.toMatchObject({
      status: "saved",
    });
  });
});
