import { mkdtemp, mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { DaemonClient } from "../../../server/test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/paseo-daemon.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

test("real owner RPC negotiates and imports a reviewed package through the retained host gateway", async () => {
  const temporaryRoot = path.resolve(os.tmpdir());
  const root = await mkdtemp(path.join(temporaryRoot, "amble-setup-import-wire-"));
  const relative = path.relative(temporaryRoot, path.resolve(root));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("Unsafe test fixture root");
  if (path.dirname(path.resolve(root)) !== temporaryRoot)
    throw new Error("Unsafe test cleanup target");
  const project = path.join(root, "project");
  const staticDir = path.join(root, "static");
  await mkdir(project);
  await mkdir(staticDir);
  const daemon = await createTestPaseoDaemon({
    paseoHomeRoot: path.join(root, "host"),
    staticDir,
    cleanup: false,
    mcpEnabled: false,
    pluginsEnabled: false,
    relayEnabled: false,
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    const added = await client.addProject(project);
    expect(added.error).toBeNull();
    const request = {
      projectId: added.project!.projectId,
      kind: "skill" as const,
      namespace: "team-review",
      target: "agents" as const,
      source: "Selected test fixture",
      files: [
        {
          path: "SKILL.md",
          content:
            "---\nname: team-review\ndescription: Review project changes\n---\nReview the requested project changes.\n",
        },
      ],
    };
    const preview = await client.previewSetupImport(request);
    expect(preview.files).toHaveLength(2);
    expect(preview.files.every((file) => file.status === "new")).toBe(true);
    const imported = await client.applySetupImport(request, preview.revision);
    expect(imported.status).toBe("imported");
    expect(await readFile(path.join(project, ".agents/skills/team-review/SKILL.md"), "utf8")).toBe(
      request.files[0]!.content,
    );
    const provenance = JSON.parse(
      await readFile(
        path.join(project, ".agents/skills/team-review/amble-import-provenance.json"),
        "utf8",
      ),
    );
    expect(provenance.executableTrust).toBe("not-granted");
    const next = await client.previewSetupImport(request);
    expect(next.files.every((file) => file.status === "identical")).toBe(true);
    expect(
      (await client.applySetupImport(request, next.revision)).files.every(
        (file) => file.status === "identical",
      ),
    ).toBe(true);
    await expect(
      client.previewSetupImport({
        ...request,
        files: [{ path: "../../outside.md", content: "outside" }],
      }),
    ).rejects.toThrow("SETUP_IMPORT_INVALID_PATH");
  } finally {
    await client.close();
    await daemon.close();
    // Delete only the verified, newly created test directory.
    await removeTempDir(root);
  }
}, 30_000);
