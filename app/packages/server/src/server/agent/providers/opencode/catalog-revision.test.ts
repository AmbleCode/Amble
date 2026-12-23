import { afterEach, expect, test } from "vitest";
import { mkdir, writeFile, rm, symlink } from "node:fs/promises";
import path from "node:path";
import { openCodeCatalogRevision } from "./catalog-revision.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function fixture() {
  const root = await createTempDir("oc-revision-", { cleanup: "manual" });
  roots.push(root);
  const env = {
    OPENCODE_TEST_HOME: root,
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_DATA_HOME: path.join(root, "data"),
  };
  const config = path.join(env.XDG_CONFIG_HOME, "opencode");
  const workspace = path.join(root, "project");
  await Promise.all([mkdir(config, { recursive: true }), mkdir(workspace)]);
  return { env, config, workspace };
}
test("unchanged inputs have a stable private revision; config, auth, project and environment edits invalidate it", async () => {
  const { env, config, workspace } = await fixture();
  let previous = await openCodeCatalogRevision(env, [workspace]);
  expect(previous).toMatch(/^[a-f0-9]{64}$/);
  expect(await openCodeCatalogRevision(env, [workspace])).toBe(previous);
  for (const [file, content] of [
    [path.join(config, "opencode.jsonc"), '{ "model": "opencode/free" }'],
    [
      path.join(env.XDG_DATA_HOME, "opencode", "auth.json"),
      '{ "opencode": { "type": "api", "key": "fixture-secret" } }',
    ],
    [
      path.join(workspace, "opencode.json"),
      '{ "agent": { "review": { "description": "Changed" } } }',
    ],
  ]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
    const current = await openCodeCatalogRevision(env, [workspace]);
    expect(current).toMatch(/^[a-f0-9]{64}$/);
    expect(current).not.toBe(previous);
    previous = current;
  }
  expect(
    await openCodeCatalogRevision({ ...env, OPENAI_API_KEY: "new-fixture-key" }, [workspace]),
  ).not.toBe(previous);
  expect(previous).not.toContain("fixture-secret");
});
test.each([
  '{ "plugin": ["third-party-plugin"] }',
  '{ "instructions": ["../outside.md"] }',
  '{ "model": "{file:../outside.txt}" }',
  '{ "provider": { "external": {} } }',
  '{ "remote": { "type": "wellknown", "token": "fixture-secret" } }',
])("untracked runtime dependencies retain full reload: %s", async (configContent) => {
  const { env, config, workspace } = await fixture();
  await writeFile(path.join(config, "opencode.json"), configContent);
  expect(await openCodeCatalogRevision(env, [workspace])).toBeUndefined();
});
test("inline configuration and local plugin discovery also retain full reload", async () => {
  const { env, config, workspace } = await fixture();
  expect(
    await openCodeCatalogRevision({ ...env, OPENCODE_CONFIG_CONTENT: '{"plugin":["remote"]}' }, [
      workspace,
    ]),
  ).toBeUndefined();
  await mkdir(path.join(config, "plugins"));
  await writeFile(path.join(config, "plugins", "custom.ts"), "export default {}");
  expect(await openCodeCatalogRevision(env, [workspace])).toBeUndefined();
});
test("oversized and linked configuration cannot authorize reuse", async () => {
  const { env, config, workspace } = await fixture();
  const large = path.join(config, "large.json");
  await writeFile(large, "x".repeat(1024 * 1024 + 1));
  expect(await openCodeCatalogRevision(env, [workspace])).toBeUndefined();
  await rm(large);
  const destination = path.join(config, "outside");
  await symlink(workspace, destination, process.platform === "win32" ? "junction" : "dir");
  expect(await openCodeCatalogRevision(env, [workspace])).toBeUndefined();
});

test("an aborted refresh does not scan inputs or turn cancellation into reusable identity", async () => {
  const controller = new AbortController();
  controller.abort(new Error("fixture refresh expired"));
  await expect(openCodeCatalogRevision({}, [], controller.signal)).rejects.toThrow(
    "fixture refresh expired",
  );
});

test("public model cache changes invalidate reuse without reading large metadata bodies", async () => {
  const { env, workspace } = await fixture();
  const cache = path.join(env.OPENCODE_TEST_HOME, ".cache", "opencode", "models.json");
  const before = await openCodeCatalogRevision(env, [workspace]);
  await mkdir(path.dirname(cache), { recursive: true });
  await writeFile(cache, "x".repeat(2 * 1024 * 1024));
  const after = await openCodeCatalogRevision(env, [workspace]);
  expect(after).toMatch(/^[a-f0-9]{64}$/);
  expect(after).not.toBe(before);
  expect(
    await openCodeCatalogRevision({ ...env, OPENCODE_CONFIG: "relative.json" }, [workspace]),
  ).toBeUndefined();
});

test.each([
  String.raw`{"pl\u0075gin":["file:///outside/plugin.js"]}`,
  String.raw`{"prov\u0069der":{"external":{}}}`,
  String.raw`{"instruct\u0069ons":["../outside.md"]}`,
  String.raw`{"remote_conf\u0069g":"https://outside.invalid/config"}`,
  String.raw`{"model":"\u007bfile:../outside.txt}"}`,
  String.raw`{"remote":{"type":"wellkn\u006fwn","token":"fixture-secret"}}`,
  '{"plugin" /* hidden separator */ :["file:///outside/plugin.js"]}',
  '{"provider" // hidden separator\n :{"external":{}}}',
])("ambiguous external dependencies cannot certify reuse: %s", async (configContent) => {
  const { env, config, workspace } = await fixture();
  expect(
    await openCodeCatalogRevision({ ...env, OPENCODE_CONFIG_CONTENT: configContent }, [workspace]),
  ).toBeUndefined();
  await writeFile(path.join(config, "opencode.jsonc"), configContent);
  expect(await openCodeCatalogRevision(env, [workspace])).toBeUndefined();
});
