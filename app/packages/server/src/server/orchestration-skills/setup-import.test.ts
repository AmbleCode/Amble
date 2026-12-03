import {
  link,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createSetupImportService, type SetupImportRequest } from "./setup-import.js";
import { resolveExplorerFilePath } from "../file-explorer/service.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture(aliasRoot = false) {
  const container = await mkdtemp(path.join(os.tmpdir(), "amble-reviewed-import-"));
  roots.push(container);
  const rootPath = aliasRoot ? path.join(container, "approved-root") : container;
  const canonicalRoot = aliasRoot ? path.join(container, "actual-project") : container;
  if (aliasRoot) {
    await mkdir(canonicalRoot);
    await symlink(canonicalRoot, rootPath, process.platform === "win32" ? "junction" : "dir");
  }
  const authorize = vi.fn(async (_id: string) => true);
  const resolveProject = vi.fn(async (id: string) =>
    id === "project" ? { projectId: id, projectName: "Example", rootPath } : undefined,
  );
  const service = createSetupImportService({ authorize, resolveProject });
  const request: SetupImportRequest = {
    projectId: "project",
    namespace: "team-guide",
    target: "agents",
    kind: "skill",
    source: "Team export / MIT",
    files: [
      {
        path: "SKILL.md",
        content:
          "---\nname: team-guide\ndescription: Team conventions\n---\nRead references/guide.md",
      },
      { path: "references/guide.md", content: "Use narrow public interfaces." },
      { path: "LICENSE", content: "MIT license" },
    ],
  };
  return { rootPath, canonicalRoot, authorize, resolveProject, service, request };
}
test.each(["skill", "instructions", "mcp-reference"] as const)(
  "imports and deduplicates %s through an approved root alias",
  async (kind) => {
    const { rootPath, canonicalRoot, resolveProject, service, request } = await fixture(true);
    expect(await resolveExplorerFilePath({ root: rootPath, relativePath: "." })).toBe(
      await realpath(canonicalRoot),
    );
    expect(await realpath(rootPath)).not.toBe(rootPath);
    let files = request.files;
    if (kind === "instructions") {
      files = [{ path: "AGENTS.md", content: "Reviewed project rules" }];
    } else if (kind === "mcp-reference") {
      files = [
        {
          path: "mcp.json",
          content:
            '{"mcpServers":{"team-guide-docs":{"type":"http","url":"https://example.test/mcp"}}}',
        },
      ];
    }
    const input: SetupImportRequest = {
      ...request,
      kind,
      target: kind === "instructions" ? "claude" : "agents",
      files,
    };
    const preview = await service.preview(input);
    expect((await service.apply(input, preview.revision)).status).toBe("imported");
    for (const file of preview.files) {
      expect(await readFile(path.join(canonicalRoot, file.path), "utf8")).toBe(file.content);
    }
    expect((await resolveProject("project"))?.rootPath).toBe(rootPath);
    const retry = await service.preview(input);
    expect(retry.files.every((file) => file.status === "identical")).toBe(true);
    expect(
      (await service.apply(input, retry.revision)).files.every(
        (file) => file.status === "identical",
      ),
    ).toBe(true);
  },
);
test.each(["outside-junction", "inside-junction", "hardlink"] as const)(
  "approved root alias still refuses a descendant %s before writes",
  async (kind) => {
    const { rootPath, canonicalRoot, service, request } = await fixture(true);
    const preview = await service.preview(request);
    let preserved: string;
    if (kind === "hardlink") {
      preserved = path.join(canonicalRoot, "owner.md");
      await writeFile(preserved, "Owner's draft");
      await mkdir(path.join(canonicalRoot, preview.destination), { recursive: true });
      await link(preserved, path.join(canonicalRoot, preview.destination, "SKILL.md"));
    } else {
      const target =
        kind === "inside-junction"
          ? path.join(canonicalRoot, "redirect")
          : await mkdtemp(path.join(os.tmpdir(), "amble-import-other-"));
      if (kind === "outside-junction") roots.push(target);
      await mkdir(target, { recursive: true });
      preserved = path.join(target, "owner.md");
      await writeFile(preserved, "Owner's draft");
      await symlink(
        target,
        path.join(rootPath, ".agents"),
        process.platform === "win32" ? "junction" : "dir",
      );
    }
    await expect(service.preview(request)).rejects.toThrow();
    await expect(service.apply(request, preview.revision)).rejects.toThrow();
    expect(await readFile(preserved, "utf8")).toBe("Owner's draft");
  },
);
test("approved root alias preserves changed destination bytes after stale review", async () => {
  const { canonicalRoot, service, request } = await fixture(true);
  const preview = await service.preview(request);
  await mkdir(path.join(canonicalRoot, preview.destination), { recursive: true });
  const definition = path.join(canonicalRoot, preview.destination, "SKILL.md");
  await writeFile(definition, "Owner's draft");
  expect((await service.apply(request, preview.revision)).status).toBe("conflict");
  expect(await readFile(definition, "utf8")).toBe("Owner's draft");
});
test("retargeting an approved root alias invalidates its reviewed destination before writes", async () => {
  const { rootPath, canonicalRoot, service, request } = await fixture(true);
  const preview = await service.preview(request);
  const replacement = await mkdtemp(path.join(os.tmpdir(), "amble-import-retarget-"));
  roots.push(replacement);
  await rm(rootPath, { recursive: true, force: true });
  await symlink(replacement, rootPath, process.platform === "win32" ? "junction" : "dir");
  expect(await realpath(rootPath)).toBe(await realpath(replacement));
  expect(await service.apply(request, preview.revision)).toMatchObject({
    status: "conflict",
    files: [],
  });
  expect(await readdir(canonicalRoot)).toEqual([]);
  expect(await readdir(replacement)).toEqual([]);
});
test("approved root alias retains mid-write revocation and inactive definition until fresh review", async () => {
  const { canonicalRoot, service, request, authorize } = await fixture(true);
  const preview = await service.preview(request);
  const companions = path.join(canonicalRoot, preview.destination, "references");
  let revoked = false;
  authorize.mockImplementation(async () => {
    const files = await readdir(companions).catch(() => [] as string[]);
    if (files.some((name) => name.startsWith(".amble-import-"))) revoked = true;
    return !revoked;
  });
  expect((await service.apply(request, preview.revision)).status).toBe("partial");
  expect(revoked).toBe(true);
  await expect(
    readFile(path.join(canonicalRoot, preview.destination, "SKILL.md")),
  ).rejects.toThrow();
  expect(await readdir(companions)).toEqual([]);
  authorize.mockResolvedValue(true);
  const retry = await service.preview(request);
  expect((await service.apply(request, retry.revision)).status).toBe("imported");
});
test("imports reviewed companions, provenance and definition; retries dedupe without overwriting", async () => {
  const { rootPath, service, request } = await fixture();
  const preview = await service.preview(request);
  expect(preview.files).toHaveLength(4);
  expect(preview.files.every((file) => file.status === "new")).toBe(true);
  expect((await service.apply(request, preview.revision)).status).toBe("imported");
  expect(
    await readFile(path.join(rootPath, preview.destination, "references/guide.md"), "utf8"),
  ).toBe(request.files[1]!.content);
  const provenance = JSON.parse(
    await readFile(
      path.join(rootPath, preview.destination, "amble-import-provenance.json"),
      "utf8",
    ),
  );
  expect(provenance).toMatchObject({
    source: "Team export / MIT",
    executableTrust: "not-granted",
  });
  const again = await service.preview(request);
  expect(again.files.every((file) => file.status === "identical")).toBe(true);
  expect(
    (await service.apply(request, again.revision)).files.every(
      (file) => file.status === "identical",
    ),
  ).toBe(true);
});
test("installs one reviewed skill into every requested native root", async () => {
  const { rootPath, service, request } = await fixture();
  const input: SetupImportRequest = { ...request, targets: ["agents", "claude"] };
  const preview = await service.preview(input);
  expect(preview.destination).toBe(".agents/skills/team-guide, .claude/skills/team-guide");
  expect(preview.files).toHaveLength(8);
  const applied = await service.apply(input, preview.revision);
  expect(applied.status).toBe("imported");
  expect(applied.files.slice(-2).every((file) => file.path.endsWith("/SKILL.md"))).toBe(true);
  for (const directory of [".agents/skills/team-guide", ".claude/skills/team-guide"]) {
    expect(await readFile(path.join(rootPath, directory, "SKILL.md"), "utf8")).toBe(
      request.files[0]!.content,
    );
    expect(await readFile(path.join(rootPath, directory, "references/guide.md"), "utf8")).toBe(
      request.files[1]!.content,
    );
    const provenance = JSON.parse(
      await readFile(path.join(rootPath, directory, "amble-import-provenance.json"), "utf8"),
    );
    expect(provenance).toMatchObject({
      target: "agents",
      targets: ["agents", "claude"],
      destination: directory,
    });
  }
  expect((await service.preview(input)).files.every((file) => file.status === "identical")).toBe(
    true,
  );
});
test("accepts a curated SKILL.md with its provenance comment in both native roots", async () => {
  const { rootPath, service, request } = await fixture();
  const content = [
    "---",
    "name: team-guide",
    "description: Team conventions",
    "---",
    "",
    "<!--",
    "Source: Amble curated marketplace. Adapted from widely used public agent practices for web design.",
    "Not copied from a named upstream repository; no endorsement is implied.",
    "Starting point only. Review and edit this file for the project before relying on it.",
    "-->",
    "",
    "# Team guide",
    "",
    "Start with the one action the page asks people to take.",
  ].join("\n");
  const input: SetupImportRequest = {
    ...request,
    targets: ["agents", "claude"],
    files: [{ path: "SKILL.md", content }],
  };
  const preview = await service.preview(input);
  // The guard flags the hidden HTML comment for review, so the owner must acknowledge it (ADR-0198).
  expect(preview.scan).toMatchObject({ severity: "review", requiresAcknowledgement: true });
  expect((await service.apply(input, preview.revision, true)).status).toBe("imported");
  for (const directory of [".agents/skills/team-guide", ".claude/skills/team-guide"])
    expect(await readFile(path.join(rootPath, directory, "SKILL.md"), "utf8")).toBe(content);
});
test("rejects repeated or unknown native roots before writing", async () => {
  const { service, request } = await fixture();
  await expect(service.preview({ ...request, targets: ["agents", "agents"] })).rejects.toThrow(
    "SETUP_IMPORT_INVALID",
  );
  await expect(
    service.preview({ ...request, targets: ["agents", "unknown" as never] }),
  ).rejects.toThrow("SETUP_IMPORT_INVALID");
});
test("a changed destination rejects stale review and preserves the user's edit", async () => {
  const { rootPath, service, request } = await fixture();
  const preview = await service.preview(request);
  await mkdir(path.join(rootPath, preview.destination), { recursive: true });
  await writeFile(path.join(rootPath, preview.destination, "SKILL.md"), "Owner's draft");
  expect((await service.apply(request, preview.revision)).status).toBe("conflict");
  expect(
    (await service.preview(request)).files.find((file) => file.path.endsWith("SKILL.md"))?.status,
  ).toBe("conflict");
  expect(await readFile(path.join(rootPath, preview.destination, "SKILL.md"), "utf8")).toBe(
    "Owner's draft",
  );
});
test("authorization precedes package parsing and project lookup", async () => {
  const { service, authorize, resolveProject, request } = await fixture();
  authorize.mockResolvedValue(false);
  await expect(service.preview({ ...request, files: null as never })).rejects.toThrow(
    "SETUP_IMPORT_DENIED",
  );
  expect(resolveProject).not.toHaveBeenCalled();
});
test.each([
  ["../escape.md", "safe", "INVALID_PATH"],
  ["references/../../escape.md", "safe", "INVALID_PATH"],
  ["scripts/run.sh", "echo hi", "EXECUTABLE_UNSUPPORTED"],
  ["hooks.json", '{"hooks":{}}', "EXECUTABLE_UNSUPPORTED"],
  ["notes.md", "api_key=sk-123456789012345678901234", "CREDENTIALS_DENIED"],
  ["notes.md", "-----BEGIN RSA PRIVATE KEY-----", "CREDENTIALS_DENIED"],
  ["auth.json", '{"value":"123"}', "CREDENTIALS_DENIED"],
  ["notes.md", "x".repeat(128 * 1024 + 1), "TOO_LARGE"],
])("rejects whole package containing %s", async (file, content, code) => {
  const { service, request } = await fixture();
  await expect(
    service.preview({
      ...request,
      files: [...request.files, { path: file, content }],
    }),
  ).rejects.toThrow(`SETUP_IMPORT_${code}`);
});
test("rejects case-folded duplicate files and package namespace escape", async () => {
  const { service, request } = await fixture();
  await expect(service.preview({ ...request, namespace: "../bad" })).rejects.toThrow(
    "SETUP_IMPORT_INVALID",
  );
  await expect(
    service.preview({
      ...request,
      files: [...request.files, { path: "license", content: "duplicate" }],
    }),
  ).rejects.toThrow("SETUP_IMPORT_INVALID_PATH");
});
test("rejects symlinked destination ancestors", async () => {
  const { rootPath, service, request } = await fixture();
  const elsewhere = await mkdtemp(path.join(os.tmpdir(), "amble-import-other-"));
  roots.push(elsewhere);
  await symlink(
    elsewhere,
    path.join(rootPath, ".agents"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(service.preview(request)).rejects.toThrow();
});
test("revocation during writes leaves the definition inactive and retry preserves completed companions", async () => {
  const { rootPath, service, request, authorize } = await fixture();
  const preview = await service.preview(request);
  let calls = 0;
  authorize.mockImplementation(async () => ++calls < 10);
  const partial = await service.apply(request, preview.revision);
  expect(partial.status).toBe("partial");
  await expect(readFile(path.join(rootPath, preview.destination, "SKILL.md"))).rejects.toThrow();
  authorize.mockResolvedValue(true);
  const retry = await service.preview(request);
  expect((await service.apply(request, retry.revision)).status).toBe("imported");
});
test("instructions use provider destination and preserve existing instructions", async () => {
  const { rootPath, service, request } = await fixture();
  const input: SetupImportRequest = {
    ...request,
    kind: "instructions",
    target: "claude",
    files: [{ path: "AGENTS.md", content: "Reviewed project rules" }],
  };
  const preview = await service.preview(input);
  expect(preview.destination).toBe("CLAUDE.md");
  expect((await service.apply(input, preview.revision)).status).toBe("imported");
  expect(await readFile(path.join(rootPath, "CLAUDE.md"), "utf8")).toBe("Reviewed project rules");
});
test("MCP configuration is an inert reference with provenance; protected fields cannot be copied", async () => {
  const { rootPath, service, request } = await fixture();
  const input: SetupImportRequest = {
    ...request,
    kind: "mcp-reference",
    files: [
      {
        path: "mcp.json",
        content:
          '{"mcpServers":{"team-guide-docs":{"type":"http","url":"https://example.test/mcp"}}}',
      },
    ],
  };
  const preview = await service.preview(input);
  expect(preview.destination).toBe(".amble/setup-import/team-guide/mcp.json");
  expect((await service.apply(input, preview.revision)).status).toBe("imported");
  expect(await readFile(path.join(rootPath, preview.destination), "utf8")).toBe(
    input.files[0]!.content,
  );
  await expect(
    service.preview({
      ...input,
      files: [
        {
          path: "mcp.json",
          content: '{"mcpServers":{"local":{"command":"node","env":{"UNKNOWN":"opaque"}}}}',
        },
      ],
    }),
  ).rejects.toThrow("SETUP_IMPORT_CREDENTIALS_DENIED");
});
